// scripts/verifyEnvIsolation.mjs
// Checks the BEHAVIOUR of the four apps' Supabase configuration with the real vite.config.ts and the real supabaseClient.ts of each app.
// Offline: @supabase/supabase-js is replaced by a recorder when a client file is loaded, every address and key given here is made up,
// and nothing connects anywhere. Builds go to a temporary folder (the apps' dist folders are not touched).
//
//   node scripts/verifyEnvIsolation.mjs              everything, including one production-style build of each app (a few minutes)
//   node scripts/verifyEnvIsolation.mjs --no-build   without those builds
//
// Exit code 0 when every line passes.
import { build, createServer, resolveConfig } from 'vite';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { SAKAY_DEMO_PROJECT_REF: DEMO, describeTarget } = createRequire(import.meta.url)('./lib/targetGuard.js');
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHARED = path.join(REPO, 'packages', 'shared', 'src').replace(/\\/g, '/');
const APPS = ['passenger-pwa', 'driver-pwa', 'toda-portal', 'lgu-portal'];
const WITH_BUILDS = !process.argv.includes('--no-build');

const OTHER = 'bbbbbbbbbbbbbbbbbbbb';   // stands for any project that is not SAKAY-Demo, the live one included
const KEY = 'sb_publishable_made_up_for_the_isolation_check';
const address = (ref) => `https://${ref}.supabase.co`;
const development = (ref) => ({ VITE_SAKAY_ENV: 'development', VITE_SUPABASE_URL: address(ref), VITE_SUPABASE_ANON_KEY: KEY });
const production = { VITE_SAKAY_ENV: 'production', VITE_SUPABASE_URL: address(OTHER), VITE_SUPABASE_ANON_KEY: KEY, VITE_EXPECTED_SUPABASE_REF: OTHER };

const work = mkdtempSync(path.join(tmpdir(), 'sakay-env-'));
const emptyEnvDir = path.join(work, 'no-env-files');
mkdirSync(emptyEnvDir);
const supabaseStub = path.join(work, 'supabase-js.mjs');
writeFileSync(supabaseStub, 'export function createClient(url, key) { globalThis.__sakayClients.push({ url, key }); return {}; }\n');
const sharedStub = path.join(work, 'shared.mjs');
writeFileSync(sharedStub, 'export const createSessionAwareFetch = () => () => { throw new Error("no network here"); };\n');

let failures = 0;
function check(label, passed, detail = '') {
  if (!passed) failures += 1;
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${label}${!passed && detail ? `  - ${detail}` : ''}`);
}

/** The VITE_ variables of this process become exactly `env` (they take priority over any .env file) */
function setEnv(env, ciBranch) {
  for (const name of Object.keys(process.env)) if (name.startsWith('VITE_') || name === 'WORKERS_CI_BRANCH') delete process.env[name];
  Object.assign(process.env, env);
  if (ciBranch) process.env.WORKERS_CI_BRANCH = ciBranch;
}

/** What Vite does with the app's real config: null when it goes on, the message when it stops */
async function startupError(app, command, env, { envDir = emptyEnvDir, ciBranch } = {}) {
  setEnv(env, ciBranch);
  const root = path.join(REPO, 'apps', app);
  try {
    await resolveConfig({ configFile: path.join(root, 'vite.config.ts'), root, envDir, logLevel: 'silent' }, command, command === 'build' ? 'production' : 'development');
    return null;
  } catch (error) {
    return String(error.message ?? error);
  }
}

/** Loads the app's real supabaseClient.ts (as a development server would) and reports which clients it created */
async function loadClient(app, env) {
  setEnv(env);
  globalThis.__sakayClients = [];
  const server = await createServer({
    configFile: false,
    root: path.join(REPO, 'apps', app),
    envDir: emptyEnvDir,
    logLevel: 'silent',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: {
      alias: [
        { find: /^@supabase\/supabase-js$/, replacement: supabaseStub },
        { find: /^@sakay\/shared$/, replacement: sharedStub },
        { find: /^@sakay\/shared\//, replacement: `${SHARED}/` },
      ],
    },
  });
  let error = null;
  try {
    await server.ssrLoadModule('/src/services/supabaseClient.ts');
  } catch (e) {
    error = e;
  } finally {
    await server.close();
  }
  return { clients: globalThis.__sakayClients, error };
}

const filesUnder = (dir) => readdirSync(dir).flatMap((name) => {
  const full = path.join(dir, name);
  return statSync(full).isDirectory() ? filesUnder(full) : [full];
});

try {
  for (const app of APPS) {
    console.log(`\n== ${app}`);

    for (const command of ['serve', 'build']) {
      const label = command === 'serve' ? 'dev server' : 'build';
      const nothing = await startupError(app, command, {});
      check(`${label} stops with no configuration and names what is missing`,
        Boolean(nothing) && ['VITE_SAKAY_ENV', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'].every((n) => nothing.includes(n)), nothing ?? 'it went on');
    }
    for (const missing of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) {
      const env = { ...development(DEMO) };
      delete env[missing];
      const message = await startupError(app, 'serve', env);
      check(`stops without ${missing}`, Boolean(message?.includes(`${missing} is not set`)), message ?? 'it went on');
    }
    check('development refuses a project that is not SAKAY-Demo', Boolean((await startupError(app, 'serve', development(OTHER)))?.includes('not SAKAY-Demo')));
    check('the dev server refuses production settings', Boolean((await startupError(app, 'serve', production))?.includes('development server')));
    check('a branch preview build refuses production settings', Boolean((await startupError(app, 'build', production, { ciBranch: 'some-branch' }))?.includes('other than main')));
    const onMain = await startupError(app, 'build', production, { ciBranch: 'main' });
    check('a complete production configuration is accepted on main', onMain === null, onMain ?? '');

    const ownEnv = path.join(REPO, 'apps', app, '.env');
    if (existsSync(ownEnv)) {
      setEnv({});
      const root = path.join(REPO, 'apps', app);
      try {
        const config = await resolveConfig({ configFile: path.join(root, 'vite.config.ts'), root, logLevel: 'silent' }, 'serve', 'development');
        check("this computer's .env targets SAKAY-Demo", describeTarget(config.env.VITE_SUPABASE_URL).kind === 'demo');
      } catch (error) {
        check("this computer's .env targets SAKAY-Demo", false, String(error.message ?? error));
      }
    } else {
      console.log('SKIP  no .env file in this app on this computer');
    }

    for (const env of [development(DEMO), { ...development(DEMO), VITE_SUPABASE_URL: 'http://127.0.0.1:9' }]) {
      const { clients, error } = await loadClient(app, env);
      check(`supabaseClient.ts creates one client, for exactly the configured ${env.VITE_SUPABASE_URL.includes('127.0.0.1') ? 'local address' : 'project'}`,
        !error && clients.length === 1 && clients[0].url === env.VITE_SUPABASE_URL && clients[0].key === KEY, error ? String(error.message) : `${clients.length} client(s)`);
    }
    for (const [label, env] of [['nothing configured', {}], ['another project in development', development(OTHER)]]) {
      const { clients, error } = await loadClient(app, env);
      check(`supabaseClient.ts creates NO client with ${label}`, clients.length === 0 && error?.name === 'SupabaseConfigError', error ? error.name : `${clients.length} client(s)`);
    }

    if (WITH_BUILDS) {
      setEnv(production);
      process.env.NODE_ENV = 'production'; // the dev-server checks above leave it on "development", which would bundle development React
      const root = path.join(REPO, 'apps', app);
      const outDir = path.join(work, 'dist', app);
      try {
        await build({ configFile: path.join(root, 'vite.config.ts'), root, envDir: emptyEnvDir, logLevel: 'silent', build: { outDir, emptyOutDir: true } });
        const text = filesUnder(outDir).filter((f) => /\.(js|html|json|webmanifest)$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
        const hosts = [...new Set(text.match(/[a-z0-9]{20}\.supabase\.(co|in)/g) ?? [])];
        check('the built app names the configured project and no other', hosts.length === 1 && hosts[0] === `${OTHER}.supabase.co`, `addresses found: ${hosts.length}`);
        check('the built app carries no other database key', !/eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.|sb_secret_[A-Za-z0-9]{16,}/.test(text));
      } catch (error) {
        check('a production-style build succeeds', false, String(error.message ?? error));
      }
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
