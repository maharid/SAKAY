// scripts/lib/targetGuard.js
// Which database a script is about to talk to, decided BEFORE it connects. SAKAY-Demo and a database on this computer run normally.
// Every other target is refused. The few maintenance tools that legitimately run on the live project take an explicit opt-in:
// BOTH --production AND --confirm-project=<that project's id>. A target that cannot be recognised is always refused.
// No address, key or password is ever printed.

// Keep equal to packages/shared/src/utils/supabaseConfig.ts (server/test/scriptGuards.test.ts checks it).
const SAKAY_DEMO_PROJECT_REF = 'ymifvqqwxpvtvgtdjyvy';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const UNKNOWN = { kind: 'unknown', ref: null };

function classify(hostname, user) {
  const host = String(hostname).toLowerCase();
  if (LOCAL_HOSTS.has(host)) return { kind: 'local', ref: null };
  let ref = null;
  const direct = /^(?:db\.)?([a-z0-9]{20})\.supabase\.co$/.exec(host);        // https://<ref>.supabase.co and db.<ref>.supabase.co
  if (direct) ref = direct[1];
  else if (host.endsWith('.pooler.supabase.com')) {                            // the pooler names the project in the user: postgres.<ref>
    const pooled = /^[a-z0-9_]+\.([a-z0-9]{20})$/.exec(user);
    if (pooled) ref = pooled[1];
  }
  if (!ref) return UNKNOWN;
  return { kind: ref === SAKAY_DEMO_PROJECT_REF ? 'demo' : 'other', ref };
}

/** target: an https or postgres URL, or a node-postgres config ({ connectionString } or { host, user }) */
function describeTarget(target) {
  if (target && typeof target === 'object') {
    if (target.connectionString !== undefined) return describeTarget(target.connectionString);
    return classify(target.host || '', target.user || '');
  }
  try {
    const url = new URL(String(target || ''));
    // node-postgres lets query parameters replace the host or the user, so such a string says one thing and connects to another
    if (['host', 'hostaddr', 'user', 'port', 'service', 'options'].some((name) => url.searchParams.has(name))) return UNKNOWN;
    return classify(url.hostname, decodeURIComponent(url.username || ''));
  } catch {
    return UNKNOWN;
  }
}

function checkTarget(target, { productionAllowed = false, argv = process.argv.slice(2) } = {}) {
  const found = describeTarget(target);
  if (found.kind === 'demo' || found.kind === 'local') return { allowed: true, production: false, ...found };
  if (found.kind === 'unknown') {
    return { allowed: false, reason: 'The target database is missing or not recognised. Expected SAKAY-Demo or a database on this computer.' };
  }
  if (!productionAllowed) {
    return { allowed: false, reason: 'The target is not SAKAY-Demo or a database on this computer, and this script runs nowhere else.' };
  }
  const confirmed = argv.find((a) => a.startsWith('--confirm-project='));
  if (!argv.includes('--production') || !confirmed || confirmed.slice('--confirm-project='.length) !== found.ref) {
    return {
      allowed: false,
      reason: "The target is not SAKAY-Demo or this computer. To really run it there, add BOTH --production and --confirm-project=<that project's id, from the Supabase dashboard>.",
    };
  }
  return { allowed: true, production: true, ...found };
}

/** Exits (code 2) unless the target is allowed. Call it before opening any connection. */
function requireSafeTarget(target, options) {
  const verdict = checkTarget(target, options);
  if (!verdict.allowed) {
    console.error(`STOP: nothing was contacted. ${verdict.reason}`);
    process.exit(2);
  }
  if (verdict.production) console.log('WARNING: this is NOT SAKAY-Demo. Running there because --production and --confirm-project were both given.');
  return verdict;
}

module.exports = { SAKAY_DEMO_PROJECT_REF, describeTarget, checkTarget, requireSafeTarget };
