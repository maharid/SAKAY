// The passenger app's sign-in gate: the gate shared with the driver app (@sakay/shared, useSessionGate.ts), given the passenger app's protected
// addresses (utils/signedInRoutes.ts), its auth client and its sign-in page.
import { useNavigate } from 'react-router-dom';
import { useSessionGate } from '@sakay/shared';
import { supabase } from '../services/supabaseClient';
import { needsSignedInPassenger } from '../utils/signedInRoutes';

export function useSignedInGate(pathname: string): boolean {
  const navigate = useNavigate();
  return useSessionGate(pathname, needsSignedInPassenger(pathname), supabase.auth, () => navigate('/login', { replace: true }));
}
