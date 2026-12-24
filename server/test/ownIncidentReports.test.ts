import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('each app lists, shows and withdraws only the reports its own user filed', () => {
  it('the Passenger app asks for passenger-filed reports on the list, the report page and the withdrawal', () => {
    const service = file('apps/passenger-pwa/src/services/incidentService.ts');
    assert.equal(service.match(/\.eq\('reported_by', 'Passenger'\)/g)?.length, 3);
  });

  it('the Driver app asks for driver-filed reports on the list and the report page', () => {
    const service = file('apps/driver-pwa/src/services/incidentService.ts');
    assert.equal(service.match(/\.eq\('reported_by', 'Driver'\)/g)?.length, 2);
  });

  it('the Driver app reaches "My Reports" from Help & Support', () => {
    assert.match(file('apps/driver-pwa/src/features/account-management/pages/DriverSupportPage.tsx'), /navigate\('\/driver\/my-reports'\)/);
    const app = file('apps/driver-pwa/src/App.tsx');
    assert.match(app, /path="\/driver\/my-reports" element=\{<DriverReportsPage \/>\}/);
    assert.match(app, /path="\/driver\/my-reports\/:reportId" element=\{<DriverReportsPage \/>\}/);
  });
});
