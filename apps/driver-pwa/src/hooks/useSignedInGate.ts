// The driver app's sign-in gate: the gate shared with the passenger app (@sakay/shared, useSessionGate.ts), given the driver app's protected
// addresses (utils/signedInRoutes.ts), its auth client and its sign-in page.
import { useNavigate } from 'react-router-dom';
import { useSessionGate } from '@sakay/shared';
import { supabase } from '../services/supabaseClient';
import { needsSignedInDriver } from '../utils/signedInRoutes';

export function useSignedInGate(pathname: string): boolean {
  const navigate = useNavigate();
  return useSessionGate(pathname, needsSignedInDriver(pathname), supabase.auth, () => navigate('/driver/login', { replace: true }));
}
