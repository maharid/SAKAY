/**
 * Which Supabase project an app talks to, decided ONLY from explicit configuration. There is no built-in project to fall back to:
 * a build or a dev server without a complete, consistent configuration stops with a list of what is wrong.
 *
 * Used by the four `supabaseClient.ts` files (at start-up, in the browser) and by `packages/shared/build/supabaseConfigGuard.mjs`
 * (when Vite starts or builds). Keep this file free of imports: both of them load it.
 *
 * The contract (names only, no values):
 *   VITE_SAKAY_ENV                development | demo | production           what this build is for (always required)
 *   VITE_SUPABASE_URL             https://<project-id>.supabase.co          (http://localhost or 127.0.0.1 is accepted for `development` only)
 *   VITE_SUPABASE_ANON_KEY        the project's PUBLIC key                  (never a service-role / secret key: refused)
 *   VITE_EXPECTED_SUPABASE_REF    the project id this environment must use  (required for demo and production; must equal the id in the URL)
 *
 * Which project each environment may use:
 *   development, demo   SAKAY-Demo only (development may also use a Supabase running on this computer)
 *   production          the project named in VITE_EXPECTED_SUPABASE_REF, never SAKAY-Demo, and never from a development server
 */

/**
 * SAKAY-Demo, the only hosted project a development or demo build may use. This is an allow-list, not a default: nothing is ever
 * filled in from it. (The server and the scripts keep their own copy of this id; server/test/scriptGuards.test.ts keeps them equal.)
 */
export const SAKAY_DEMO_PROJECT_REF = 'ymifvqqwxpvtvgtdjyvy';

export type SakayEnvironment = 'development' | 'demo' | 'production';

export interface SupabaseConfigEnv {
  VITE_SAKAY_ENV?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  VITE_EXPECTED_SUPABASE_REF?: string;
}

export interface SupabaseConfigOptions {
  /** true under `npm run dev` (a Vite development server) */
  devServer?: boolean;
  /** the Git branch a hosting service is building (Cloudflare sets WORKERS_CI_BRANCH); unset on a developer's computer */
  ciBranch?: string;
}

export type SupabaseConfigResult =
  | { ok: true; environment: SakayEnvironment; url: string; anonKey: string; projectRef: string | null }
  | { ok: false; problems: string[] };

const ENVIRONMENTS: readonly SakayEnvironment[] = ['development', 'demo', 'production'];
const HOSTED_URL = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/;
const LOCAL_URL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/;
const PRODUCTION_BRANCH = 'main';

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
export function readSupabaseConfig(env: SupabaseConfigEnv, options: SupabaseConfigOptions = {}): SupabaseConfigResult {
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

  if ((mode === 'demo' || mode === 'production') && !expected) {
    problems.push('VITE_EXPECTED_SUPABASE_REF is not set (required for demo and production builds).');
  }
  if (expected && projectRef && projectRef !== expected) {
    problems.push('VITE_SUPABASE_URL is not the project this environment is meant to use (VITE_EXPECTED_SUPABASE_REF).');
  }

  if ((mode === 'development' || mode === 'demo') && projectRef && projectRef !== SAKAY_DEMO_PROJECT_REF) {
    problems.push('VITE_SUPABASE_URL is not SAKAY-Demo, the only hosted project a development or demo build may use.');
  }

  if (mode === 'production') {
    if (projectRef === SAKAY_DEMO_PROJECT_REF) problems.push('VITE_SUPABASE_URL is SAKAY-Demo, which a production build must not use.');
    if (options.devServer) problems.push('VITE_SAKAY_ENV=production is refused by a development server (npm run dev). Production settings are for builds only.');
    if (options.ciBranch && options.ciBranch !== PRODUCTION_BRANCH) {
      problems.push('VITE_SAKAY_ENV=production is refused on a branch other than main (a preview build must not use production).');
    }
  }

  return problems.length ? { ok: false, problems } : { ok: true, environment: mode, url, anonKey, projectRef };
}

export class SupabaseConfigError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`This app is not configured. No database was contacted. ${problems.join(' ')}`);
    this.name = 'SupabaseConfigError';
    this.problems = problems;
  }
}

/** A plain page listing what is wrong (variable names only). Built with the DOM so that it needs nothing of the app, which never starts. */
function showConfigurationScreen(problems: string[]): void {
  if (typeof document === 'undefined' || !document.body) return;

  const screen = document.createElement('main');
  screen.setAttribute('role', 'alert');
  screen.style.cssText = 'box-sizing:border-box;max-width:560px;margin:0 auto;padding:48px 24px;font-family:system-ui,sans-serif;line-height:1.5;color:#1d1d1f;';

  const title = document.createElement('h1');
  title.style.cssText = 'font-size:22px;margin:0 0 12px;';
  title.textContent = 'This app is not configured';

  const intro = document.createElement('p');
  intro.textContent = 'It did not connect to any database. Correct these settings, then restart or rebuild:';

  const list = document.createElement('ul');
  list.style.paddingLeft = '20px';
  for (const problem of problems) {
    const item = document.createElement('li');
    item.style.marginBottom = '8px';
    item.textContent = problem;
    list.appendChild(item);
  }

  screen.append(title, intro, list);
  document.body.replaceChildren(screen);
  document.body.style.background = '#ffffff';
}

/** The configuration, or nothing: on a problem it shows the screen above and throws, so no Supabase client is ever created. */
export function requireSupabaseConfig(env: SupabaseConfigEnv, options: SupabaseConfigOptions = {}): Extract<SupabaseConfigResult, { ok: true }> {
  const result = readSupabaseConfig(env, options);
  if (result.ok === false) {
    showConfigurationScreen(result.problems);
    throw new SupabaseConfigError(result.problems);
  }
  return result as Extract<SupabaseConfigResult, { ok: true }>;
}
