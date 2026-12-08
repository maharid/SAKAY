// The explicit Supabase configuration contract (packages/shared/src/utils/supabaseConfig.ts), used by the four apps at start-up and by Vite:
// a build must say what it is for and which project it talks to, nothing falls back to a built-in project, a secret key is refused, and
// development or demo can never be pointed at any hosted project but SAKAY-Demo.
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readSupabaseConfig, requireSupabaseConfig, SupabaseConfigError, SAKAY_DEMO_PROJECT_REF, type SupabaseConfigEnv, type SupabaseConfigOptions } from '../../packages/shared/src/utils/supabaseConfig';

const DEMO = SAKAY_DEMO_PROJECT_REF;
const OTHER = 'bbbbbbbbbbbbbbbbbbbb';   // stands for any project that is not SAKAY-Demo, the live one included
const jwt = (role: string) => `x.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.y`;
const address = (ref: string) => `https://${ref}.supabase.co`;

const development = { VITE_SAKAY_ENV: 'development', VITE_SUPABASE_URL: address(DEMO), VITE_SUPABASE_ANON_KEY: jwt('anon') };
const demo = { ...development, VITE_SAKAY_ENV: 'demo', VITE_EXPECTED_SUPABASE_REF: DEMO };
const production = { VITE_SAKAY_ENV: 'production', VITE_SUPABASE_URL: address(OTHER), VITE_SUPABASE_ANON_KEY: jwt('anon'), VITE_EXPECTED_SUPABASE_REF: OTHER };

function problems(env: SupabaseConfigEnv, options?: SupabaseConfigOptions): string {
  const result = readSupabaseConfig(env, options);
  assert.equal(result.ok, false, 'this configuration must be refused');
  return result.ok === false ? result.problems.join(' ') : '';
}

describe('readSupabaseConfig', () => {
  it('accepts a complete development, demo and production configuration, and returns exactly what was configured', () => {
    for (const env of [development, demo, production]) {
      const result = readSupabaseConfig(env);
      assert.equal(result.ok, true, env.VITE_SAKAY_ENV);
      if (result.ok === true) {
        assert.equal(result.url, env.VITE_SUPABASE_URL);
        assert.equal(result.anonKey, env.VITE_SUPABASE_ANON_KEY);
      }
    }
    assert.equal(readSupabaseConfig(development, { devServer: true }).ok, true);
    assert.equal(readSupabaseConfig(demo, { devServer: true }).ok, true);
    assert.equal(readSupabaseConfig(production, { ciBranch: 'main' }).ok, true);
  });

  it('an empty environment is an error that names every missing variable', () => {
    const text = problems({});
    for (const name of ['VITE_SAKAY_ENV', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) assert.ok(text.includes(name), name);
  });

  it('a missing URL or key never falls back to anything', () => {
    for (const env of [development, demo, production]) {
      for (const missing of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const) {
        assert.match(problems({ ...env, [missing]: undefined }), new RegExp(`${missing} is not set`));
        assert.match(problems({ ...env, [missing]: '   ' }), new RegExp(`${missing} is not set`));
      }
    }
  });

  it('development and demo may use SAKAY-Demo only, even when another project is named as the expected one', () => {
    for (const env of [development, demo]) {
      const text = problems({ ...env, VITE_SUPABASE_URL: address(OTHER), VITE_EXPECTED_SUPABASE_REF: OTHER });
      assert.match(text, /not SAKAY-Demo/);
      assert.ok(!text.includes(OTHER), 'an address must not be echoed');
    }
    assert.match(problems({ ...development, VITE_SUPABASE_URL: address(OTHER) }), /not SAKAY-Demo/);
  });

  it('a demo or production build must name the project it is meant for, and the URL must be that project', () => {
    assert.match(problems({ ...demo, VITE_EXPECTED_SUPABASE_REF: undefined }), /VITE_EXPECTED_SUPABASE_REF is not set/);
    assert.match(problems({ ...production, VITE_EXPECTED_SUPABASE_REF: undefined }), /VITE_EXPECTED_SUPABASE_REF is not set/);
    assert.match(problems({ ...production, VITE_EXPECTED_SUPABASE_REF: 'cccccccccccccccccccc' }), /not the project this environment is meant to use/);
    assert.match(problems({ ...development, VITE_EXPECTED_SUPABASE_REF: OTHER }), /not the project this environment is meant to use/);
  });

  it('a production build cannot be SAKAY-Demo, cannot run on a development server and cannot be a branch preview', () => {
    assert.match(problems({ ...production, VITE_SUPABASE_URL: address(DEMO), VITE_EXPECTED_SUPABASE_REF: DEMO }), /production build must not use/);
    assert.match(problems(production, { devServer: true }), /refused by a development server/);
    assert.match(problems(production, { ciBranch: 'feature/x' }), /branch other than main/);
  });

  it('refuses a service-role key (legacy JWT or sb_secret_) in a browser build', () => {
    assert.match(problems({ ...development, VITE_SUPABASE_ANON_KEY: jwt('service_role') }), /secret \(service-role\) key/);
    assert.match(problems({ ...development, VITE_SUPABASE_ANON_KEY: 'sb_secret_abc123' }), /secret \(service-role\) key/);
    assert.equal(readSupabaseConfig({ ...development, VITE_SUPABASE_ANON_KEY: 'sb_publishable_abc123' }).ok, true);
  });

  it('a local address is for development only; other addresses are refused', () => {
    assert.equal(readSupabaseConfig({ ...development, VITE_SUPABASE_URL: 'http://localhost:54321' }).ok, true);
    assert.equal(readSupabaseConfig({ ...development, VITE_SUPABASE_URL: 'http://127.0.0.1:9' }).ok, true);
    problems({ ...demo, VITE_SUPABASE_URL: 'http://localhost:54321' });
    problems({ ...production, VITE_SUPABASE_URL: 'http://localhost:54321' });
    for (const bad of ['https://example.com', `http://${DEMO}.supabase.co`, `${address(DEMO)}/rest/v1`, `${address(DEMO)}.evil.test`, DEMO]) {
      assert.match(problems({ ...development, VITE_SUPABASE_URL: bad }), /not a Supabase project address/);
    }
  });

  it('an unknown environment name is refused', () => {
    assert.match(problems({ ...demo, VITE_SAKAY_ENV: 'staging' }), /VITE_SAKAY_ENV must be one of/);
  });
});

describe('requireSupabaseConfig', () => {
  it('returns the configured project, or throws naming the variables and quoting no value', () => {
    assert.equal(requireSupabaseConfig(development).url, address(DEMO));
    const secret = 'sb_secret_do_not_echo_me';
    assert.throws(
      () => requireSupabaseConfig({ VITE_SAKAY_ENV: 'production', VITE_SUPABASE_ANON_KEY: secret }),
      (error: unknown) => {
        assert.ok(error instanceof SupabaseConfigError);
        assert.ok(error.message.includes('VITE_SUPABASE_URL is not set'));
        assert.ok(!error.message.includes(secret));
        assert.ok(error.problems.length > 0);
        return true;
      },
    );
  });
});
