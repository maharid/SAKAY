// scripts/supabaseDbPush.js   (npm run supabase:db-push)
// `supabase db push` applies every migration a database does not list as applied. This wrapper decides WHICH database from the
// connection string itself, before the Supabase CLI starts, and hands the CLI exactly that string (--db-url), so a linked project or a
// SUPABASE_* variable cannot choose another one.
//
// SAKAY-Demo or a database on this computer ONLY. There is deliberately no production switch: live migrations are applied by hand
// (Supabase SQL editor, see docs/hosted-migration-*.md). The string is DATABASE_URL from this terminal, else from server/.env.
//
//   npm run supabase:db-push
//   node scripts/supabaseDbPush.js --dry-run
//
// Exit code 2 = refused, nothing was started. Otherwise the CLI's own exit code. The connection string is never printed.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { describeTarget } = require('./lib/targetGuard');

const REPO = path.join(__dirname, '..');
const PASSED_ON = ['--dry-run', '--include-all'];

/** What would be run for these arguments and this environment. Starts nothing. */
function planPush(argv, env) {
  const refused = argv.filter((a) => !PASSED_ON.includes(a));
  if (refused.length) {
    const names = refused.map((a) => (a.startsWith('-') ? a.split('=')[0] : 'a value')).join(', '); // never echo a value
    return { ok: false, reason: `Not accepted: ${names}. Only ${PASSED_ON.join(' and ')} are passed on, and the target always comes from DATABASE_URL.` };
  }
  const url = String(env.DATABASE_URL || '').trim();
  if (!url) return { ok: false, reason: 'DATABASE_URL is not set (server/.env or this terminal), so the target cannot be identified.' };
  const { kind } = describeTarget(url);
  if (kind === 'unknown') return { ok: false, reason: 'DATABASE_URL does not identify a Supabase project or a database on this computer.' };
  if (kind !== 'demo' && kind !== 'local') {
    return { ok: false, reason: 'DATABASE_URL is not SAKAY-Demo or a database on this computer. This command never pushes anywhere else.' };
  }
  const flags = [...argv];
  // PowerShell drops the "--" in `npm run x -- --dry-run`, and npm then keeps the flag for itself: a requested dry run must stay one
  if (env.npm_config_dry_run === 'true' && !flags.includes('--dry-run')) flags.push('--dry-run');
  return { ok: true, kind, cliArgs: ['supabase', 'db', 'push', '--db-url', url, ...flags] };
}

function findNpxCli(env) {
  const node = path.dirname(process.execPath);
  return [
    env.npm_execpath && path.join(path.dirname(env.npm_execpath), 'npx-cli.js'),
    path.join(node, 'node_modules', 'npm', 'bin', 'npx-cli.js'),
    path.join(node, '..', 'lib', 'node_modules', 'npm', 'bin', 'npx-cli.js'),
  ].find((candidate) => candidate && fs.existsSync(candidate));
}

/** Starts the CLI without a shell, so nothing in the connection string is ever interpreted */
function startCli(cliArgs, env) {
  const npx = findNpxCli(env);
  if (!npx) {
    console.error('STOP: nothing was contacted. npx was not found next to this Node installation.');
    return 2;
  }
  const childEnv = { ...env };
  // these could fill in or replace parts of the target
  for (const name of Object.keys(childEnv)) if (/^PG|^SUPABASE_(PROJECT_ID|DB_URL)$|^DATABASE_URL$/.test(name)) delete childEnv[name];
  const child = spawnSync(process.execPath, [npx, ...cliArgs], { cwd: REPO, env: childEnv, stdio: 'inherit' });
  return child.status ?? 1;
}

function main({ argv = process.argv.slice(2), env = process.env, start = startCli } = {}) {
  const plan = planPush(argv, env);
  if (!plan.ok) {
    console.error(`STOP: nothing was contacted. ${plan.reason}`);
    return 2;
  }
  console.log(`Target: ${plan.kind === 'demo' ? 'SAKAY-Demo' : 'a database on this computer'}`);
  return start(plan.cliArgs, env);
}

/** DATABASE_URL from the terminal, else the one line of server/.env (nothing else from that file reaches the CLI) */
function environment() {
  const env = { ...process.env };
  const file = path.join(REPO, 'server', '.env');
  if (env.DATABASE_URL === undefined && fs.existsSync(file)) env.DATABASE_URL = require('dotenv').parse(fs.readFileSync(file)).DATABASE_URL;
  return env;
}

if (require.main === module) process.exitCode = main({ env: environment() });

module.exports = { planPush, findNpxCli, main };
