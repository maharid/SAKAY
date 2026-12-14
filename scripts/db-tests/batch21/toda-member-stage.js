// Checklist B2-2 and B2-9: the Members list says where an application really stands. No database: the shared rule of the TODA portal.
//   Before: every member without an LGU decision read 'Pending LGU Review', also before the TODA had decided and after it had rejected.
const path = require('path');
const { buildSync } = require('esbuild');

const source = path.resolve(__dirname, '../../../apps/toda-portal/src/utils/applicantStage.ts');
const code = buildSync({ entryPoints: [source], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text;
const loaded = { exports: {} };
new Function('module', 'exports', code)(loaded, loaded.exports);
const { memberStage, memberStageBadge } = loaded.exports;

let passed = 0;
let failed = 0;
const CASES = [
  // TODA stage, LGU stage, account status, what the list must say
  ['Submitted', 'Pending', 'Pending Verification', 'Awaiting Screening'],
  ['Rejected', 'Pending', 'Rejected', 'Rejected by TODA'],
  ['Resubmission Required', 'Pending', 'Resubmission Required', 'Resubmission Required'],
  ['Endorsed', 'Pending', 'Pending Verification', 'Pending LGU Review'],
  ['Endorsed', 'Approved', 'Verified', 'Verified by LGU'],
  ['Endorsed', 'Rejected', 'Rejected', 'Rejected by LGU'],
  ['Endorsed', 'Resubmission Required', 'Resubmission Required', 'Returned by LGU'],
  // a record verified before the two stages existed keeps reading as verified
  ['Submitted', 'Approved', 'Verified', 'Verified by LGU'],
  [null, null, 'Verified', 'Verified by LGU'],
  [null, null, 'Pending Verification', 'Pending LGU Review'],
];
for (const [toda, lgu, account, expected] of CASES) {
  const badge = memberStageBadge(memberStage({ affiliation_toda_status: toda, affiliation_lgu_status: lgu, account_status: account }));
  const shown = badge.label || badge.status;
  const ok = shown === expected;
  ok ? passed++ : failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  TODA ${toda}, LGU ${lgu}, account ${account} -> ${shown}${ok ? '' : ` (expected ${expected})`}`);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
