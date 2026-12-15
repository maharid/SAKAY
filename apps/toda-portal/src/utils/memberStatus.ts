/**
 * The account status the Members list shows. A TODA's own suspension is a different thing from an LGU one: the list names whose it is, so the
 * administrator is never offered to lift what only the LGU can lift (checklist B3 item 6).
 */
export function memberAccountStatus(
  driver: { account_status?: string | null; closed_at?: string | null; suspension_kind?: string | null } | null | undefined,
  todaSuspended: boolean,
): string {
  if (!driver) return 'Not Registered';
  if (driver.closed_at) return 'Closed';
  switch (driver.account_status) {
    case 'Deactivated':
      return 'Deactivated';
    case 'Suspended':
      // the automatic suspension of the strike ladder was not imposed by anyone: it ends on its date
      return driver.suspension_kind === 'LADDER' ? 'Suspended (Strikes)' : 'LGU Suspended';
    case 'Active':
    case 'Verified':
      return todaSuspended ? 'TODA Suspended' : 'Active';
    case 'Pending':
    case 'Pending Verification':
      return 'Pending Verification';
    default:
      return driver.account_status || 'Active';
  }
}
