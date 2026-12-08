// `npm run supabase:db-push` applies every pending migration, so scripts/supabaseDbPush.js decides the target from the connection string
// before the Supabase CLI is started. The CLI is NEVER started here: it is replaced by a recorder, and where the real script runs, both
// the network (noNetwork.cjs) and starting programs (noSpawn.cjs) are cut off. Every address and password is made up.
//   run:  cd server && npx tsx --test test/*.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAKAY_DEMO_PROJECT_REF as DEMO } from '../../packages/shared/src/utils/supabaseConfig';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
type Env = Record<string, string | undefined>;
const push = createRequire(import.meta.url)('../../scripts/supabaseDbPush.js') as {
  planPush: (argv: string[], env: Env) => { ok: boolean; kind?: string; reason?: string; cliArgs?: string[] };
  main: (options: { argv: string[]; env: Env; start: (cliArgs: string[]) => number }) => number;
};

const OTHER = 'bbbbbbbbbbbbbbbbbbbb';   // stands for any project that is not SAKAY-Demo, the live one included
const pooler = (ref: string) => `postgresql://postgres.${ref}:made-up@aws-0-test.pooler.supabase.com:5432/postgres`;
const direct = (ref: string) => `postgresql://postgres:made-up@db.${ref}.supabase.co:5432/postgres`;
const LOCAL = 'postgresql://postgres:made-up@127.0.0.1:54322/postgres';

const REFUSED_TARGETS: Array<[string, string | undefined]> = [
  ['no DATABASE_URL', undefined],
  ['an empty one', '  '],
  ['another project (pooler)', pooler(OTHER)],
  ['another project (direct)', direct(OTHER)],
  ['a host that is no Supabase project', 'postgresql://postgres:made-up@db.example.com:5432/postgres'],
  ['a pooler without a project in the user', 'postgresql://postgres:made-up@aws-0-test.pooler.supabase.com:5432/postgres'],
  ['a host parameter behind a demo address', `${pooler(DEMO)}?host=db.${OTHER}.supabase.co`],
  ['a tenant option behind a demo address', `${pooler(DEMO)}?options=reference%3D${OTHER}`],
  ['two hosts', `postgresql://postgres:made-up@localhost,db.${OTHER}.supabase.co/postgres`],
  ['not an address', `host=db.${OTHER}.supabase.co user=postgres`],
];
const REFUSED_ARGUMENTS = [
  ['--linked'], ['--local'], ['--db-url', pooler(OTHER)], [`--db-url=${pooler(OTHER)}`], ['--project-ref', OTHER], ['--yes'], ['--include-seed'],
  ['--production', `--confirm-project=${OTHER}`], ['--password=made-up-secret'], ['extra'],
];

describe('planPush', () => {
  it('passes SAKAY-Demo and a local database to the CLI as exactly the string it checked', () => {
    for (const [url, kind] of [[pooler(DEMO), 'demo'], [direct(DEMO), 'demo'], [LOCAL, 'local']]) {
      const plan = push.planPush([], { DATABASE_URL: url });
      assert.equal(plan.ok, true, kind);
      assert.equal(plan.kind, kind);
      assert.deepEqual(plan.cliArgs, ['supabase', 'db', 'push', '--db-url', url]);
    }
    assert.deepEqual(push.planPush(['--dry-run', '--include-all'], { DATABASE_URL: LOCAL }).cliArgs, ['supabase', 'db', 'push', '--db-url', LOCAL, '--dry-run', '--include-all']);
  });

  it('refuses every other or unidentified target', () => {
    for (const [label, url] of REFUSED_TARGETS) assert.equal(push.planPush([], { DATABASE_URL: url }).ok, false, label);
  });

  it('refuses every argument that could choose a target or skip a question, with no way to opt in to another project', () => {
    for (const argv of REFUSED_ARGUMENTS) {
      assert.equal(push.planPush(argv, { DATABASE_URL: pooler(DEMO) }).ok, false, argv.join(' '));
      assert.equal(push.planPush(argv, { DATABASE_URL: pooler(OTHER) }).ok, false, argv.join(' '));
    }
  });

  it('a linked-project variable changes nothing', () => {
    assert.equal(push.planPush([], { DATABASE_URL: pooler(OTHER), SUPABASE_PROJECT_ID: DEMO, VITE_SAKAY_ENV: 'demo', SAKAY_ENV: 'demo' }).ok, false);
    assert.equal(push.planPush([], { SUPABASE_PROJECT_ID: DEMO, SUPABASE_DB_URL: pooler(DEMO) }).ok, false);
  });

  it('keeps a dry run when npm swallowed the flag', () => {
    assert.ok(push.planPush([], { DATABASE_URL: LOCAL, npm_config_dry_run: 'true' }).cliArgs!.includes('--dry-run'));
  });

  it('never quotes a value in a refusal', () => {
    for (const argv of [[`--db-url=${pooler(OTHER)}`], ['--password=made-up-secret'], ['made-up-secret']]) {
      const reason = push.planPush(argv, { DATABASE_URL: LOCAL }).reason!;
      assert.ok(!reason.includes('made-up') && !reason.includes(OTHER), reason);
    }
    assert.ok(!push.planPush([], { DATABASE_URL: pooler(OTHER) }).reason!.includes(OTHER));
  });

  it('main starts the CLI only for an allowed target', () => {
    const started: string[][] = [];
    const start = (cliArgs: string[]) => { started.push(cliArgs); return 0; };
    for (const [, url] of REFUSED_TARGETS) assert.equal(push.main({ argv: [], env: { DATABASE_URL: url }, start }), 2);
    assert.equal(started.length, 0);
    assert.equal(push.main({ argv: [], env: { DATABASE_URL: pooler(DEMO) }, start }), 0);
    assert.equal(started.length, 1);
  });
});

describe('the command itself', () => {
  const run = (url: string, args: string[] = []) => {
    const child = spawnSync(process.execPath, ['--require', path.join(HERE, 'noNetwork.cjs'), '--require', path.join(HERE, 'noSpawn.cjs'), 'scripts/supabaseDbPush.js', ...args],
      { cwd: REPO, env: { ...process.env, DATABASE_URL: url }, encoding: 'utf8', timeout: 60_000 });
    return { status: child.status, out: `${child.stdout}${child.stderr}` };
  };

  it('refuses without starting anything', () => {
    for (const [url, args] of [[pooler(OTHER), []], ['', []], [pooler(OTHER), ['--production', `--confirm-project=${OTHER}`]], [pooler(DEMO), ['--linked']]] as Array<[string, string[]]>) {
      const result = run(url, args);
      assert.equal(result.status, 2, result.out.slice(0, 200));
      assert.match(result.out, /STOP: nothing was contacted/);
      assert.ok(!/SPAWN_ATTEMPT|NETWORK_ATTEMPT/.test(result.out));
      assert.ok(!result.out.includes('made-up'), 'no connection string in the output');
    }
  });

  it('control: for SAKAY-Demo it goes on to start the CLI (the test stops it there)', () => {
    const result = run(pooler(DEMO), ['--dry-run']);
    assert.match(result.out, /Target: SAKAY-Demo/);
    assert.match(result.out, /SPAWN_ATTEMPT/);
    assert.ok(!result.out.includes('made-up'));
  });

  it('is what npm run supabase:db-push runs, and no npm script calls the CLI directly', () => {
    const scripts = (JSON.parse(readFileSync(path.join(REPO, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts;
    assert.equal(scripts['supabase:db-push'], 'node scripts/supabaseDbPush.js');
    for (const [name, command] of Object.entries(scripts)) assert.ok(!/supabase (db|link|migration)/.test(command), name);
  });
});
