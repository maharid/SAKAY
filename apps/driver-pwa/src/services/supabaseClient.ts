import { createClient } from '@supabase/supabase-js';
import { requireSupabaseConfig } from '@sakay/shared/utils/supabaseConfig';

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

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// Earlier versions kept the account password in this browser (plain text) so the OTP screen could sign in again. Nothing reads it any
// more; remove whatever those versions left behind.
try {
  localStorage.removeItem('sakay_driver_password');
  localStorage.removeItem('sakay_driver_auth_email');
} catch {
  // storage can be unavailable (private mode): then there is nothing to clean up
}
