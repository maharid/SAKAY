// The explicit Supabase configuration contract (packages/shared/src/utils/supabaseConfig.ts): a build must say what it is for and which project it talks to,
// nothing falls back to a built-in project, a secret key is refused, and a demo build cannot be pointed at another project by accident.
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readSupabaseConfig } from '../../packages/shared/src/utils/supabaseConfig';

const DEMO_REF = 'aaaaaaaaaaaaaaaaaaaa';
const PROD_REF = 'bbbbbbbbbbbbbbbbbbbb';
const jwt = (role: string) => `x.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.y`;
const demo = { VITE_SAKAY_ENV: 'demo', VITE_SUPABASE_URL: `https://${DEMO_REF}.supabase.co`, VITE_SUPABASE_ANON_KEY: jwt('anon'), VITE_EXPECTED_SUPABASE_REF: DEMO_REF };

describe('readSupabaseConfig', () => {
  it('accepts a complete demo and production configuration', () => {
    const d = readSupabaseConfig(demo);
    assert.equal(d.ok, true);
    if (d.ok) { assert.equal(d.environment, 'demo'); assert.equal(d.projectRef, DEMO_REF); }
    const p = readSupabaseConfig({ ...demo, VITE_SAKAY_ENV: 'production', VITE_SUPABASE_URL: `https://${PROD_REF}.supabase.co`, VITE_EXPECTED_SUPABASE_REF: PROD_REF });
    assert.equal(p.ok, true);
  });

  it('an empty environment is an error that names every missing variable, and no value is ever quoted', () => {
    const r = readSupabaseConfig({});
    assert.equal(r.ok, false);
    if (!r.ok) {
      const text = r.problems.join(' ');
      for (const name of ['VITE_SAKAY_ENV', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) assert.ok(text.includes(name), name);
    }
  });

  it('a missing URL or key never falls back to anything', () => {
    for (const missing of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const) {
      const r = readSupabaseConfig({ ...demo, [missing]: undefined });
      assert.equal(r.ok, false, missing);
    }
  });

  it('a demo or production build must name the project it is meant for, and the URL must be that project', () => {
    assert.equal(readSupabaseConfig({ ...demo, VITE_EXPECTED_SUPABASE_REF: undefined }).ok, false);
    const wrong = readSupabaseConfig({ ...demo, VITE_SUPABASE_URL: `https://${PROD_REF}.supabase.co` });
    assert.equal(wrong.ok, false);
    if (!wrong.ok) {
      assert.match(wrong.problems.join(' '), /not the project this environment is meant to use/);
      assert.ok(!wrong.problems.join(' ').includes(PROD_REF), 'an address must not be echoed');
    }
  });

  it('refuses a service-role key (legacy JWT or sb_secret_) in a browser build', () => {
    assert.equal(readSupabaseConfig({ ...demo, VITE_SUPABASE_ANON_KEY: jwt('service_role') }).ok, false);
    assert.equal(readSupabaseConfig({ ...demo, VITE_SUPABASE_ANON_KEY: 'sb_secret_abc123' }).ok, false);
    assert.equal(readSupabaseConfig({ ...demo, VITE_SUPABASE_ANON_KEY: 'sb_publishable_abc123' }).ok, true);
  });

  it('a local address is for development only; other addresses are refused', () => {
    assert.equal(readSupabaseConfig({ VITE_SAKAY_ENV: 'development', VITE_SUPABASE_URL: 'http://localhost:54321', VITE_SUPABASE_ANON_KEY: jwt('anon') }).ok, true);
    assert.equal(readSupabaseConfig({ ...demo, VITE_SUPABASE_URL: 'http://localhost:54321' }).ok, false);
    assert.equal(readSupabaseConfig({ ...demo, VITE_SUPABASE_URL: 'https://example.com' }).ok, false);
  });

  it('an unknown environment name is refused', () => {
    assert.equal(readSupabaseConfig({ ...demo, VITE_SAKAY_ENV: 'staging' }).ok, false);
  });
});
