// The driver app must put nothing on the MTOP details that was not read from the driver's own permit: an unread field stays
// empty for the driver to type (apps/driver-pwa: the MTOP camera, loading, confirm and review screens and mtopOcrService).
// These screens need a browser, so this checks the source; the behaviour was tried with readable and unreadable pictures.
//   run:  cd server && npx tsx --test test/*.test.ts
import './env';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = (file: string) => readFileSync(path.join(REPO, 'apps', 'driver-pwa', 'src', file), 'utf8').replace(/\r\n/g, '\n');
const screen = (name: string) => source(`features/account-management/components/${name}.tsx`);

/** The text values written into an object literal that begins at `start` and ends at the next "\n  };". */
const literals = (text: string, start: string) => {
  const from = text.indexOf(start);
  assert.ok(from >= 0, `${start} not found`);
  const block = text.slice(from, text.indexOf('\n  };', from));
  return [...block.matchAll(/(\w+):[^\n]*?'([^'\n]+)',?\n/g)].map((m) => `${m[1]}=${m[2]}`);
};

describe('an unread MTOP stays empty', () => {
  it('neither the camera nor the loading screen falls back to the sample permit', () => {
    for (const name of ['DriverScanMtop', 'DriverMtopLoading']) {
      assert.doesNotMatch(screen(name), /defaultMtopSample|driver-mtop\.webp/, name);
    }
  });

  it('the loading screen passes on what was read and writes in no values of its own', () => {
    const loading = screen('DriverMtopLoading');
    assert.match(loading, /extracted = ocrResult\.data;/);
    for (const field of ['operatorName', 'franchiseNumber', 'plateNumber', 'chassisNumber', 'vehicleMake', 'motorNumber', 'yearModel', 'orNumber', 'expirationDate', 'authorizedRoute']) {
      assert.match(loading, new RegExp(`\\n\\s+${field}: '',\\n`), field);
    }
    assert.doesNotMatch(loading, /12-31-2026|City of Calapan|state\?\.driverName \|\|/);
  });

  it('the confirm and review screens fill nothing in when there is no scan', () => {
    assert.deepEqual(literals(screen('DriverConfirmMtopInfo'), 'const initial: MtopExtractedData'), []);
    assert.deepEqual(literals(screen('DriverConfirmAllInfo'), 'const mtopData: MtopExtractedData'), []);
  });

  it('neither reader gives a route or a date to a permit it could not read', () => {
    const reader = source('services/mtopOcrService.ts');
    const routeParser = reader.slice(reader.indexOf('export function parseMtopAuthorizedRoute'), reader.indexOf('export function parseMtopTableLine'));
    assert.doesNotMatch(routeParser, /'City of Calapan/);
    assert.match(reader, /authorizedRoute: g\.franchiseNumber \|\| g\.plateNumber \? 'Calapan City Route' : '',/);
    assert.match(reader, /authorizedRoute: authorizedRoute \|\| \(franchiseNumber \|\| plateNumber \? 'City of Calapan, Oriental Mindoro' : ''\),/);
    assert.match(reader, /expirationDate: expirationDate \|\| '',/);
  });
});
