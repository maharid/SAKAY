// The server holds the service-role key. Anywhere but the deployed Render server it may use SAKAY-Demo or a local Supabase only, whatever
// NODE_ENV or Render-looking variables are set. Child processes have the network cut off (noNetwork.cjs); every address and key is made up.
//   run:  cd server && npx tsx --test test/*.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAKAY_DEMO_PROJECT_REF, supabaseTargetProblem, type DeploymentFacts } from '../src/config/env';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.resolve(HERE, '..');
const TRIPWIRE = path.join(HERE, 'noNetwork.cjs');
const OTHER = 'bbbbbbbbbbbbbbbbbbbb';   // stands for any project that is not SAKAY-Demo, the live one included
const https = (ref: string) => `https://${ref}.supabase.co`;

const deployed: DeploymentFacts = { serverDir: '/opt/render/project/src/server', render: 'true', pullRequest: 'false', expectedRef: OTHER };
const COMPUTERS = [
  'C:\\Users\\dev\\SAKAY\\server', '/home/dev/SAKAY/server', '/Users/dev/SAKAY/server',
  'C:\\opt\\render\\project\\src\\server', '/tmp/opt/render/project/src/server', '/opt/render/project/srcs/server',
];

describe('supabaseTargetProblem', () => {
  it('SAKAY-Demo, a local Supabase and "nothing configured" are allowed anywhere', () => {
    for (const url of [https(SAKAY_DEMO_PROJECT_REF), 'http://localhost:54321', 'http://127.0.0.1:9', '', undefined]) {
      for (const serverDir of [COMPUTERS[0], deployed.serverDir]) assert.equal(supabaseTargetProblem(url, { serverDir }), null, String(url));
    }
  });

  it('on a computer, no set of Render variables, not even with a matching project id, opens another project', () => {
    for (const serverDir of COMPUTERS) {
      for (const url of [https(OTHER), `${https(OTHER)}/placeholder`]) {
        assert.ok(supabaseTargetProblem(url, { ...deployed, serverDir }), `${serverDir} ${url}`);
      }
    }
  });

  it('the deployed Render server may use the project it names, and only that one', () => {
    assert.equal(supabaseTargetProblem(https(OTHER), deployed), null);
    assert.match(supabaseTargetProblem(https(OTHER), { ...deployed, expectedRef: undefined })!, /EXPECTED_SUPABASE_REF is not set/);
    assert.match(supabaseTargetProblem(https(OTHER), { ...deployed, expectedRef: '  ' })!, /EXPECTED_SUPABASE_REF is not set/);
    assert.match(supabaseTargetProblem(https(OTHER), { ...deployed, expectedRef: 'cccccccccccccccccccc' })!, /not the project named/);
    for (const url of ['https://example.com', `${https(OTHER)}.evil.test`, `https://evil.test/${OTHER}.supabase.co`, 'not a url']) {
      assert.ok(supabaseTargetProblem(url, deployed), url);
    }
  });

  it('needs Render itself and refuses a pull-request preview', () => {
    for (const render of [undefined, '', 'false', '1', 'yes']) assert.ok(supabaseTargetProblem(https(OTHER), { ...deployed, render }), String(render));
    assert.match(supabaseTargetProblem(https(OTHER), { ...deployed, pullRequest: 'true' })!, /pull-request preview/);
  });

  it('never quotes the address', () => {
    for (const facts of [{ serverDir: COMPUTERS[0] }, { ...deployed, expectedRef: 'cccccccccccccccccccc' }]) {
      assert.ok(!supabaseTargetProblem(https(OTHER), facts)!.includes(OTHER));
    }
  });
});

/** The environment of one server run: only what is given here says where it is and what it talks to (server/.env cannot replace a set value) */
function serverEnv(url: string, extra: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of Object.keys(env)) if (/^(SUPABASE_|RENDER)|^(NODE_ENV|IS_PULL_REQUEST|EXPECTED_SUPABASE_REF)$/.test(name)) delete env[name];
  return { ...env, SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: 'made-up', PORT: '0', ...extra };
}
const NODE_ARGS = ['--require', TRIPWIRE, '--import', 'tsx', 'src/index.ts'];

const BYPASS_ATTEMPTS: Array<[string, Record<string, string>]> = [
  ['nothing extra', {}],
  ['NODE_ENV=production', { NODE_ENV: 'production' }],
  ['NODE_ENV=production and RENDER=true', { NODE_ENV: 'production', RENDER: 'true' }],
  ['every Render variable and a matching project id', {
    NODE_ENV: 'production', RENDER: 'true', RENDER_SERVICE_ID: 'srv-made-up', RENDER_SERVICE_NAME: 'sakay-server', RENDER_GIT_BRANCH: 'main',
    RENDER_EXTERNAL_HOSTNAME: 'sakay-server.onrender.com', IS_PULL_REQUEST: 'false', EXPECTED_SUPABASE_REF: OTHER, CI: 'true',
  }],
];

describe('starting the server on this computer', () => {
  for (const [label, extra] of BYPASS_ATTEMPTS) {
    it(`refuses another project before listening: ${label}`, () => {
      const child = spawnSync(process.execPath, NODE_ARGS, { cwd: SERVER, env: serverEnv(https(OTHER), extra), encoding: 'utf8', timeout: 60_000 });
      const out = `${child.stdout}${child.stderr}`;
      assert.ok(!out.includes('NETWORK_ATTEMPT'));
      assert.notEqual(child.status, 0);
      assert.match(out, /SAKAY server refused to start/);
      assert.ok(!out.includes('running on'), 'it must not listen');
    });
  }

  it('control: with SAKAY-Demo it does start, also with NODE_ENV=production', async () => {
    const child = spawn(process.execPath, NODE_ARGS, { cwd: SERVER, env: serverEnv(https(SAKAY_DEMO_PROJECT_REF), { NODE_ENV: 'production' }) });
    let out = '';
    try {
      await new Promise<void>((resolve, reject) => {
        const limit = setTimeout(() => reject(new Error(`it did not start: ${out.slice(0, 300)}`)), 60_000);
        const read = (chunk: Buffer) => { out += chunk; if (out.includes('running on')) { clearTimeout(limit); resolve(); } };
        child.stdout.on('data', read);
        child.stderr.on('data', read);
        child.on('exit', () => { clearTimeout(limit); reject(new Error(`it stopped: ${out.slice(0, 300)}`)); });
      });
    } finally {
      child.removeAllListeners('exit');
      child.kill();
    }
  });

  it("reads Render's markers before server/.env is loaded", () => {
    const source = readFileSync(path.join(SERVER, 'src', 'config', 'env.ts'), 'utf8');
    const loadsFile = source.indexOf('const loaded = dotenv.config(');
    for (const marker of ['const RENDER = process.env.RENDER;', 'const IS_PULL_REQUEST = process.env.IS_PULL_REQUEST;']) {
      assert.ok(source.indexOf(marker) > 0 && source.indexOf(marker) < loadsFile, marker);
    }
  });

  it('render.yaml asks for the project identity', () => {
    assert.match(readFileSync(path.join(SERVER, '..', 'render.yaml'), 'utf8'), /- key: EXPECTED_SUPABASE_REF\s+sync: false/);
  });
});
