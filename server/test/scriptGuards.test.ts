// No script of this repository may reach the live project by accident: the operational scripts and the write test refuse any target but
// SAKAY-Demo or this computer (the server: serverTargetGuard.test.ts). Every child process here has the network cut off (noNetwork.cjs),
// and every address and key is made up.
//   run:  cd server && npx tsx --test test/*.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAKAY_DEMO_PROJECT_REF as APP_DEMO_REF } from '../../packages/shared/src/utils/supabaseConfig';
import { SAKAY_DEMO_PROJECT_REF as SERVER_DEMO_REF } from '../src/config/env';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const TRIPWIRE = path.join(HERE, 'noNetwork.cjs');
const guard = createRequire(import.meta.url)('../../scripts/lib/targetGuard.js') as {
  SAKAY_DEMO_PROJECT_REF: string;
  describeTarget: (target: unknown) => { kind: string; ref: string | null };
  checkTarget: (target: unknown, options?: { productionAllowed?: boolean; argv?: string[] }) => { allowed: boolean; reason?: string };
};

const OTHER = 'bbbbbbbbbbbbbbbbbbbb';   // stands for any project that is not SAKAY-Demo, the live one included
const pooler = (ref: string) => `postgresql://postgres.${ref}:made-up@aws-0-test.pooler.supabase.com:5432/postgres`;
const https = (ref: string) => `https://${ref}.supabase.co`;
const OPT_IN = ['--production', `--confirm-project=${OTHER}`];

/** Runs a script with every database variable replaced by made-up values for `ref` (so server/.env can supply none of its own). */
function run(file: string, args: string[], ref = OTHER, cwd = REPO) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of Object.keys(env)) if (/^(SUPABASE_|VITE_|PG|SAKAY_SCRIPT_)|^(DATABASE_URL|NODE_ENV|RENDER)$/.test(name)) delete env[name];
  Object.assign(env, {
    DATABASE_URL: pooler(ref),
    SUPABASE_URL: https(ref),
    SUPABASE_ANON_KEY: 'made-up',
    VITE_SUPABASE_URL: https(ref),
    VITE_SUPABASE_SERVICE_ROLE_KEY: 'made-up',
    SAKAY_SCRIPT_SUPABASE_URL: https(ref),
    SAKAY_SCRIPT_SUPABASE_ANON_KEY: 'made-up',
    PORT: '0',
  });
  const loader = file.endsWith('.ts') ? ['--import', 'tsx'] : [];
  const child = spawnSync(process.execPath, ['--require', TRIPWIRE, ...loader, file, ...args], { cwd, env, encoding: 'utf8', timeout: 60_000 });
  return { status: child.status, out: `${child.stdout}${child.stderr}` };
}

const DEMO_ONLY: Array<[string, string[]]> = [
  ['scripts/applyMigrations.js', []],
  ['scripts/applyBatch2Migrations.js', []],
  ['scripts/applyBatch4Migrations.js', []],
  ['scripts/applyBatch5Migrations.js', ['dryrun']],
  ['scripts/applyBatch5Migrations.js', ['apply']],
  ['scripts/applySecurityPatch.js', ['dryrun']],
  ['scripts/applySecurityPatch.js', ['apply']],
  ['scripts/checkDriverState.js', []],
  ['scripts/forceDeletePhoneSql.js', ['09000000000']],
  ['scripts/deletePhone.ts', ['09000000000']],
  ['scripts/verifyPhone.ts', ['09000000000']],
];
const MAY_OPT_IN: Array<[string, string[]]> = [
  ['scripts/applyPerimeterLockdown.js', ['preflight']],
  ['scripts/applyPerimeterLockdown.js', ['apply', 'S0']],
  ['scripts/relinkDriverLogin.js', ['09000000000']],
  ['scripts/relinkDriverLogin.js', ['09000000000', '--apply']],
  ['scripts/todaAdminLogin.js', ['DWCCTODA']],
  ['scripts/verifyPerimeter.js', []],
];

const refused = (result: { status: number | null; out: string }, label: string) => {
  assert.ok(!result.out.includes('NETWORK_ATTEMPT'), `${label} tried to connect`);
  assert.equal(result.status, 2, `${label}: ${result.out.slice(0, 300)}`);
  assert.match(result.out, /STOP: nothing was contacted/, label);
};

describe('scripts/lib/targetGuard.js', () => {
  it('recognises SAKAY-Demo, this computer and everything else', () => {
    const kind = (target: unknown) => guard.describeTarget(target).kind;
    assert.equal(kind(https(APP_DEMO_REF)), 'demo');
    assert.equal(kind(pooler(APP_DEMO_REF)), 'demo');
    assert.equal(kind(`postgresql://postgres:x@db.${APP_DEMO_REF}.supabase.co:5432/postgres`), 'demo');
    assert.equal(kind('http://127.0.0.1:54321'), 'local');
    assert.equal(kind('postgresql://postgres:x@localhost:54322/postgres'), 'local');
    assert.equal(kind({ host: 'localhost' }), 'local');
    assert.equal(kind(https(OTHER)), 'other');
    assert.equal(kind(pooler(OTHER)), 'other');
    assert.equal(kind({ connectionString: pooler(OTHER) }), 'other');
    for (const strange of [undefined, '', 'not a url', 'https://example.com', `https://${APP_DEMO_REF}.supabase.co.evil.test`,
      `${pooler(APP_DEMO_REF)}?host=aws-0-x.pooler.supabase.com`, 'postgresql://postgres:x@localhost/db?host=db.example.com', { host: '' }]) {
      assert.equal(kind(strange), 'unknown', String(strange));
    }
  });

  it('needs BOTH opt-in flags, with the right id, and only where a script allows it', () => {
    const allowed = (productionAllowed: boolean, argv: string[]) => guard.checkTarget(https(OTHER), { productionAllowed, argv }).allowed;
    assert.equal(allowed(true, OPT_IN), true);
    assert.equal(allowed(true, []), false);
    assert.equal(allowed(true, ['--production']), false);
    assert.equal(allowed(true, [`--confirm-project=${OTHER}`]), false);
    assert.equal(allowed(true, ['--production', `--confirm-project=${APP_DEMO_REF}`]), false);
    assert.equal(allowed(false, OPT_IN), false);
    assert.equal(guard.checkTarget('not a url', { productionAllowed: true, argv: OPT_IN }).allowed, false);
  });
});

describe('operational scripts', () => {
  it('refuse another project without connecting', () => {
    for (const [file, args] of [...DEMO_ONLY, ...MAY_OPT_IN]) refused(run(file, args), `${file} ${args.join(' ')}`);
  });

  it('the demo-only ones stay refused even with the opt-in flags', () => {
    for (const [file, args] of DEMO_ONLY) refused(run(file, [...args, ...OPT_IN]), `${file} with opt-in flags`);
  });

  it('half an opt-in is no opt-in', () => {
    for (const [file, args] of MAY_OPT_IN) {
      refused(run(file, [...args, '--production']), `${file} --production only`);
      refused(run(file, [...args, `--confirm-project=${OTHER}`]), `${file} --confirm-project only`);
    }
  });

  it('control: an allowed target does go on to connect (and the test stops it there)', () => {
    for (const [file, args, ref] of [
      ['scripts/applyMigrations.js', [], APP_DEMO_REF],
      ['scripts/forceDeletePhoneSql.js', ['09000000000'], APP_DEMO_REF],
      ['scripts/todaAdminLogin.js', ['DWCCTODA', ...OPT_IN], OTHER],
      ['scripts/verifyPerimeter.js', OPT_IN, OTHER],
    ] as Array<[string, string[], string]>) {
      const result = run(file, args, ref);
      assert.match(result.out, /NETWORK_ATTEMPT/, `${file}: ${result.out.slice(0, 300)}`);
    }
  });

  it('the booking-writing test refuses another project even when its id is confirmed', () => {
    const result = run('test_db_booking.js', ['--confirm-project', OTHER], OTHER, path.join(REPO, 'apps', 'passenger-pwa'));
    assert.ok(!result.out.includes('NETWORK_ATTEMPT'));
    assert.equal(result.status, 1);
    assert.match(result.out, /STOP: nothing was contacted/);
  });
});

describe('the sources', () => {
  const files = (dir: string): string[] => readdirSync(path.join(REPO, dir)).flatMap((name) => {
    const relative = `${dir}/${name}`;
    if (['node_modules', 'dist'].includes(name)) return [];
    return statSync(path.join(REPO, relative)).isDirectory() ? files(relative) : [relative];
  });
  const code = ['apps/passenger-pwa/src', 'apps/driver-pwa/src', 'apps/toda-portal/src', 'apps/lgu-portal/src', 'packages/shared/src', 'packages/shared/build', 'server/src', 'scripts']
    .flatMap(files).filter((f) => /\.(ts|tsx|js|mjs|cjs)$/.test(f));

  it('SAKAY-Demo is the same project for the apps, the server and the scripts', () => {
    assert.equal(SERVER_DEMO_REF, APP_DEMO_REF);
    assert.equal(guard.SAKAY_DEMO_PROJECT_REF, APP_DEMO_REF);
  });

  it('no code names a hosted project or carries a database key', () => {
    assert.ok(code.length > 100);
    // the database test suites (scripts/db-tests) use made-up addresses and keys against a local emulator
    for (const file of code.filter((f) => !f.startsWith('scripts/db-tests/'))) {
      const text = readFileSync(path.join(REPO, file), 'utf8');
      const hosts = (text.match(/[a-z0-9]{20}\.supabase\.(co|in)/g) ?? []).filter((h) => !h.startsWith(APP_DEMO_REF));
      assert.equal(hosts.length, 0, `${file} names a hosted project`);
      assert.ok(!/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.|sb_(secret|publishable)_[A-Za-z0-9]{16,}/.test(text), `${file} carries a key`);
    }
  });

  it('each app creates its client only from the checked configuration', () => {
    for (const app of ['passenger-pwa', 'driver-pwa', 'toda-portal', 'lgu-portal']) {
      const text = readFileSync(path.join(REPO, 'apps', app, 'src', 'services', 'supabaseClient.ts'), 'utf8');
      assert.match(text, /requireSupabaseConfig\(/, app);
      assert.ok(!/VITE_SUPABASE_(URL|ANON_KEY)\s*(\|\||\?\?)/.test(text), `${app} has a fallback`);
      assert.match(readFileSync(path.join(REPO, 'apps', app, 'vite.config.ts'), 'utf8'), /supabaseConfigGuard\(\)/, app);
    }
  });

  it('the public website has no Supabase dependency, code or configuration', () => {
    const manifest = JSON.parse(readFileSync(path.join(REPO, 'apps', 'website', 'package.json'), 'utf8')) as { dependencies?: object; devDependencies?: object };
    assert.ok(!Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }).some((name) => name.includes('supabase')));
    for (const file of files('apps/website/src').filter((f) => /\.(ts|tsx|js)$/.test(f))) {
      assert.ok(!/@supabase\/|supabaseClient|VITE_SUPABASE|\.supabase\.co/.test(readFileSync(path.join(REPO, file), 'utf8')), file);
    }
  });
});
