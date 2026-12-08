// Stops Vite (dev server and build) when an app's Supabase configuration is missing or wrong, so that a bad deploy fails on the build
// server and the version that is already live stays up. The rules are in ../src/utils/supabaseConfig.ts; the apps check them again at
// start-up. Used by the four apps' vite.config.ts.
import { readSupabaseConfig } from '../src/utils/supabaseConfig.ts';

export function supabaseConfigGuard() {
  let preview = false;
  return {
    name: 'sakay-supabase-config-guard',
    config(_userConfig, env) {
      preview = Boolean(env.isPreview);
    },
    configResolved(config) {
      // `vite preview` only serves what was already built, and that build was checked when it was made
      if (preview) return;
      const result = readSupabaseConfig(config.env, {
        devServer: config.command === 'serve',
        ciBranch: process.env.WORKERS_CI_BRANCH,
      });
      if (result.ok === false) {
        throw new Error(
          [
            'SAKAY: this app is not configured, so Vite stopped. No database was contacted.',
            ...result.problems.map((problem) => `  - ${problem}`),
            "Local work: set these in this app's .env file (see .env.example). Hosting: set them as BUILD variables.",
          ].join('\n'),
        );
      }
    },
  };
}
