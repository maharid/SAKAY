import { createClient } from '@supabase/supabase-js';
import { createSessionAwareFetch } from '@sakay/shared';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://thxcltvgwwluvsfpciyr.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRoeGNsdHZnd3dsdXZzZnBjaXlyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQyODE4NDQsImV4cCI6MjA5OTg1Nzg0NH0.wDqoMM8RoZKgJPbIBU2xDu8GWCqYpNDlR1V9JKd7Voo';

const customStorage = {
  getItem: (key: string) => {
    return window.localStorage.getItem(key) || window.sessionStorage.getItem(key) || null;
  },
  setItem: (key: string, value: string) => {
    try {
      window.localStorage.setItem(key, value);
      window.sessionStorage.setItem(key, value);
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
