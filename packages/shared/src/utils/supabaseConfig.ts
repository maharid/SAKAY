/**
 * Which Supabase project an app talks to, decided ONLY from explicit configuration (prepared for the audit's "no silent fallback to production" fix).
 *
 * NOT WIRED YET. The four `supabaseClient.ts` files still fall back to a built-in project when `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are missing.
 * Replacing that fallback changes what a build needs (the hosting build settings must then define the variables), so it waits for the owner's approval; this
 * module and its tests are the reviewed, inert half of that change.
 *
 * The contract (names only, no values anywhere):
 *   VITE_SAKAY_ENV                development | demo | production           what this build is for (always required)
 *   VITE_SUPABASE_URL             https://<project-id>.supabase.co          (http://localhost or 127.0.0.1 is accepted for `development` only)
 *   VITE_SUPABASE_ANON_KEY        the project's PUBLIC key                  (never a service-role / secret key: refused)
 *   VITE_EXPECTED_SUPABASE_REF    the project id this environment must use  (required for demo and production; must equal the id in the URL)
 */

export type SakayEnvironment = 'development' | 'demo' | 'production';

export interface SupabaseConfigEnv {
  VITE_SAKAY_ENV?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  VITE_EXPECTED_SUPABASE_REF?: string;
}

export type SupabaseConfigResult =
  | { ok: true; environment: SakayEnvironment; url: string; anonKey: string; projectRef: string | null }
  | { ok: false; problems: string[] };

const ENVIRONMENTS: readonly SakayEnvironment[] = ['development', 'demo', 'production'];
const HOSTED_URL = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/;
const LOCAL_URL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/;

/** The role a legacy (JWT) key carries, read without verifying it (only to refuse a service-role key in a browser build) */
function legacyKeyRole(key: string): string | null {
  const parts = key.split('.');
  if (parts.length !== 3) return null;
  try {
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));   // atob exists in browsers and in Node 16+
    const role = (JSON.parse(json) as { role?: unknown }).role;
    return typeof role === 'string' ? role : null;
  } catch {
    return null;
  }
}

/** Validates the environment of one build. Never includes a key or an address in a message: only variable names and what is wrong with them. */
export function readSupabaseConfig(env: SupabaseConfigEnv): SupabaseConfigResult {
  const problems: string[] = [];
  const mode = (env.VITE_SAKAY_ENV ?? '').trim() as SakayEnvironment;
  const url = (env.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = (env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  const expected = (env.VITE_EXPECTED_SUPABASE_REF ?? '').trim();

  if (!ENVIRONMENTS.includes(mode)) problems.push('VITE_SAKAY_ENV must be one of: development, demo, production.');
  if (!url) problems.push('VITE_SUPABASE_URL is not set.');
  if (!anonKey) problems.push('VITE_SUPABASE_ANON_KEY is not set.');

  let projectRef: string | null = null;
  if (url) {
    const hosted = HOSTED_URL.exec(url);
    if (hosted) projectRef = hosted[1];
    else if (LOCAL_URL.test(url)) {
      if (mode !== 'development') problems.push('VITE_SUPABASE_URL points at this computer, which only a development build may do.');
    } else problems.push('VITE_SUPABASE_URL is not a Supabase project address (https://<project-id>.supabase.co).');
  }

  if (anonKey) {
    if (anonKey.startsWith('sb_secret_') || legacyKeyRole(anonKey) === 'service_role') {
      problems.push('VITE_SUPABASE_ANON_KEY holds a secret (service-role) key. Only the public key may be in a browser build.');
    }
  }

  if (mode === 'demo' || mode === 'production') {
    if (!expected) problems.push('VITE_EXPECTED_SUPABASE_REF is not set (required for demo and production builds).');
    else if (projectRef && projectRef !== expected) problems.push('VITE_SUPABASE_URL is not the project this environment is meant to use (VITE_EXPECTED_SUPABASE_REF).');
  }

  return problems.length ? { ok: false, problems } : { ok: true, environment: mode, url, anonKey, projectRef };
}
