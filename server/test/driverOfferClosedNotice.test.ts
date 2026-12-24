// Checklist D3.8: a booking request that runs out, is cancelled or is given to another driver leaves the screen WITH a notice. Before, the card
// just vanished, the message after a late Accept was set on a card that had already closed, and the decline-reason list stayed open for the next
// request. Checked here: the two reasons and their words, and that the screens say them outside the card.
//   run:  cd server && node ../node_modules/tsx/dist/cli.mjs --test test/driverOfferClosedNotice.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { offerClosedReason, offerClosedText } from '../../apps/driver-pwa/src/utils/offerClosed';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(path.join(REPO, 'apps/driver-pwa/src', file), 'utf8').replace(/\r\n/g, '\n');
const card = read('common/components/DriverIncomingRequestModal.tsx');
const shared = read('common/components/DriverSharedRequestModal.tsx');
const session = read('contexts/DriverSessionContext.tsx');

describe('why a request left the screen', () => {
  it('ran out when the countdown was at its end, taken back while time was left', () => {
    assert.equal(offerClosedReason(0), 'expired');
    assert.equal(offerClosedReason(1), 'expired');
    assert.equal(offerClosedReason(2), 'withdrawn');
    assert.equal(offerClosedReason(14), 'withdrawn');
  });

  it('is said in English and in Tagalog', () => {
    assert.equal(offerClosedText('expired', 'en'), 'The time to answer this request has ended.');
    assert.equal(offerClosedText('expired', 'tl'), 'Tapos na ang oras para sagutin ang request na ito.');
    assert.match(offerClosedText('withdrawn', 'en'), /no longer available.*cancelled or given to another driver/);
    assert.match(offerClosedText('withdrawn', 'tl'), /Hindi na available.*ibang drayber/);
  });
});

describe('the screens say it', () => {
  it('the session records the reason when the countdown ends or the database withdraws the offer', () => {
    assert.match(session, /setOfferClosed\('expired'\)/);
    assert.match(session, /setOfferClosed\(offerClosedReason\(countdownRef\.current\)\)/);
  });

  it('the poll leaves a card alone while its Accept is on the way, so an accepted trip is never called unavailable', () => {
    assert.match(session, /answeringAttemptRef\.current === shownAttemptId\) return;/);
    assert.match(card, /setOfferAnswering\(currentAttemptId\)/);
  });

  it('the notice is shown when the card is gone', () => {
    assert.match(card, /if \(!incomingRequest\) return goneToast;/);
    assert.match(shared, /setToast\(offerClosedText\(/);
  });

  it('the decline list of one request is closed before the next one', () => {
    assert.match(card, /useEffect\(\(\) => \{\n {4}setDeclineOpen\(false\);[\s\S]*?\}, \[currentAttemptId\]\);/);
  });
});
