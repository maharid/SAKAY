import { createClient } from '@supabase/supabase-js';
import { requireSupabaseConfig } from '@sakay/shared/utils/supabaseConfig';
import { createSessionAwareFetch } from '@sakay/shared';

// No built-in project: without a complete configuration this shows what is missing and throws, before any client exists.
// The variables are read one by one so that only these four are copied into the bundle (.env.example describes them).
const { url: supabaseUrl, anonKey: supabaseAnonKey } = requireSupabaseConfig(
  {
    VITE_SAKAY_ENV: import.meta.env.VITE_SAKAY_ENV,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
    VITE_EXPECTED_SUPABASE_REF: import.meta.env.VITE_EXPECTED_SUPABASE_REF,
  },
  { devServer: import.meta.env.DEV },
);

// "Remember me" on the sign-in page: the sign-in is kept after the browser is closed, unless the person unticked it (then it lasts only as long as this tab).
const keepSignedIn = () => window.localStorage.getItem('sakay_keep_signed_in') !== 'false';

const customStorage = {
  getItem: (key: string) => {
    return window.localStorage.getItem(key) || window.sessionStorage.getItem(key) || null;
  },
  setItem: (key: string, value: string) => {
    try {
      window.sessionStorage.setItem(key, value);
      if (keepSignedIn()) window.localStorage.setItem(key, value);
      else window.localStorage.removeItem(key);
    } catch {}
  },
  removeItem: (key: string) => {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {}
  }
};

// Supabase client instance for LGU Admin Portal
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  // a 401 SAKAY_SESSION_EXPIRED (the database refusing an administrator session idle for an hour) signs the portal out at once
  global: { fetch: createSessionAwareFetch() },
  auth: {
    storage: customStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
