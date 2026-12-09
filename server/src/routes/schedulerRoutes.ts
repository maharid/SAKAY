import express, { Request, Response } from 'express';
import { supabase } from '../config/supabase.js';
import { executeSlaCascadeRun } from '../services/slaSchedulerService.js';
import { createSchedulerGuard } from '../middleware/schedulerSecret.js';
import { purgeIdentityImages } from '../services/retentionService.js';
import { describeScan, scanUploads } from '../services/uploadScanService.js';

const router = express.Router();

/**
 * Scheduler endpoints are for a cron service, never for people or browsers. The guard fails CLOSED (503) when SCHEDULER_SECRET is not
 * set (it used to fall back to a default secret that was written in this file) and compares the secret in constant time.
 */
const enforceSchedulerSecret = createSchedulerGuard();

/**
 * POST /api/scheduler/run-sla-checks
 * Executes daily SLA review checks, 30/14/3-day documentary expiry reminders with deduplication,
 * and forces documentary restriction cascade.
 */
router.post('/run-sla-checks', enforceSchedulerSecret, async (req: Request, res: Response) => {
  console.log('[Scheduler] Executing scheduled SLA and expiry cascade job via manual trigger...');

  if (!supabase) {
    res.status(503).json({
      success: false,
      error: 'Supabase client is not configured on server.',
    });
    return;
  }

  try {
    const runResult = await executeSlaCascadeRun();

    if (!runResult.success) {
      res.status(500).json({
        success: false,
        error: runResult.error || 'Execution failed',
        skipped: runResult.skipped || false,
      });
      return;
    }

    const cascadeRes = runResult.data;

    // 2. Check TODA 60-day rolling incident threshold (Rule 2.5)
    let incidentFlagsCreated = 0;
    try {
      const { data: activeTodas } = await supabase
        .from('toda')
        .select('toda_id, toda_name')
        .eq('toda_status', 'Active');

      if (activeTodas && activeTodas.length > 0) {
        for (const t of activeTodas) {
          const { data: flagCreated } = await supabase.rpc('check_toda_incident_threshold', {
            p_toda_id: t.toda_id,
          });
          if (flagCreated) incidentFlagsCreated++;
        }
      }
    } catch (incidentErr) {
      console.warn('[Scheduler Warning] Incident threshold check error:', incidentErr);
    }

    // 3. Write immutable audit log
    try {
      await supabase.from('audit_log').insert({
        action_type: 'SCHEDULED_SLA_CASCADE_EXECUTED',
        target_id: 'SYSTEM_SCHEDULER',
        actor_role: 'system',   // one name for every system-originated entry (record_policy_audit uses the same)
        details: `Automated SLA & Expiry cascade completed. Drivers restricted: ${cascadeRes?.drivers_restricted || 0}, Reminders sent: ${cascadeRes?.reminders_sent || 0}, Overdue flags: ${cascadeRes?.overdue_flags_created || 0}, TODA incident flags: ${incidentFlagsCreated}`,
        performed_at: new Date().toISOString(),
      });
    } catch (auditErr) {
      console.warn('[Scheduler Warning] Audit log write warning:', auditErr);
    }

    console.log('[Scheduler] Run completed successfully:', {
      ...cascadeRes,
      incident_flags_created: incidentFlagsCreated,
    });

    res.json({
      success: true,
      timestamp: new Date().toISOString(),
      result: cascadeRes,
      toda_incident_flags_created: incidentFlagsCreated,
    });
  } catch (err: any) {
    console.error('[Scheduler Fatal Error]:', err);
    res.status(500).json({
      success: false,
      error: err.message || 'Scheduler job failed',
    });
  }
});

/**
 * POST /api/scheduler/run-retention
 * The daily retention run (Rules 28.1 - 28.3): the database part (old GPS fixes and sessions, the queue of due identity images, accounts closed five years ago)
 * and then the files: the images the database says are due are removed through the Storage API and confirmed. The database also runs its own part from
 * pg_cron; this endpoint is for the image files, which only the server can delete. Call it once a day from an external scheduler with the scheduler secret.
 */
router.post('/run-retention', enforceSchedulerSecret, async (_req: Request, res: Response) => {
  if (!supabase) {
    res.status(503).json({ success: false, error: 'Supabase client is not configured on server.' });
    return;
  }
  try {
    const { data: job, error } = await supabase.rpc('run_retention_job');
    if (error) throw new Error(`run_retention_job: ${error.message}`);
    const images = await purgeIdentityImages(supabase);
    res.json({ success: true, timestamp: new Date().toISOString(), job, images });
  } catch (err: any) {
    console.error('[Scheduler] retention run failed:', err?.message ?? err);
    res.status(500).json({ success: false, error: err?.message || 'Retention run failed' });
  }
});

/**
 * POST /api/scheduler/run-upload-scan   (body, all optional: { "sinceHours": 26, "quarantine": true })
 * Checks the first bytes of the files added or changed recently in the private buckets (decision D-P7): a file that is not one of the kinds its bucket accepts, or whose stored type is not
 * what its content is, is moved to the bucket's _quarantine/ folder (nothing is deleted). Call it once a day, or every hour, from the external scheduler with the scheduler secret.
 * Each run that finds something writes one entry to the audit log.
 */
router.post('/run-upload-scan', enforceSchedulerSecret, async (req: Request, res: Response) => {
  if (!supabase) {
    res.status(503).json({ success: false, error: 'Supabase client is not configured on server.' });
    return;
  }
  try {
    const body = (req.body ?? {}) as { sinceHours?: unknown; quarantine?: unknown };
    const sinceHours = typeof body.sinceHours === 'number' && body.sinceHours > 0 && body.sinceHours <= 24 * 31 ? body.sinceHours : undefined;
    const result = await scanUploads(supabase, { sinceHours, quarantine: body.quarantine !== false });
    if (result.findings.length > 0 || result.errors.length > 0) {
      try {
        await supabase.from('audit_log').insert({
          action_type: result.findings.length > 0 ? 'UPLOAD_SCAN_FOUND_MISMATCH' : 'UPLOAD_SCAN_ERRORS',
          target_id: 'SYSTEM_SCHEDULER',
          actor_role: 'system',
          details: describeScan(result),
          performed_at: new Date().toISOString(),
        });
      } catch (auditErr) {
        console.warn('[Scheduler Warning] Upload scan audit write warning:', auditErr);
      }
    }
    res.json({ success: true, timestamp: new Date().toISOString(), checked: result.checked, skipped: result.skipped, found: result.findings, errors: result.errors });
  } catch (err: any) {
    console.error('[Scheduler] upload scan failed:', err?.message ?? err);
    res.status(500).json({ success: false, error: err?.message || 'Upload scan failed' });
  }
});

export default router;
