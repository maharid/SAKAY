// The OCR route (server/src/routes/ocrRoutes.ts) spends money on every call: what it accepts is decided by the file's first bytes, not by the type the client
// wrote, and a slow answer from the vision service no longer holds the request open.
//   run:  cd server && npx tsx --test test/*.test.ts
import './env';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app';
import { createAuth } from '../src/middleware/auth';
import { OcrTimeoutError, readImage, withTimeout } from '../src/routes/ocrRoutes';
import { call, fakeJwt, fakeSupabase, listen, uuid } from './helpers';

const b64 = (bytes: number[], pad = 32) => Buffer.from([...bytes, ...new Array(pad).fill(1)]).toString('base64');
const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];

describe('readImage', () => {
  it('accepts a real JPEG, PNG and WebP and reports what the bytes are', () => {
    for (const [bytes, mime] of [[JPEG, 'image/jpeg'], [PNG, 'image/png'], [WEBP, 'image/webp']] as const) {
      const r = readImage({ imageBase64: b64([...bytes]), mimeType: mime });
      assert.ok(!('error' in r), JSON.stringify(r));
      if (!('error' in r)) assert.equal(r.mimeType, mime);
    }
  });

  it('believes the bytes over the claimed type', () => {
    const r = readImage({ imageBase64: b64(PNG), mimeType: 'image/jpeg' });
    assert.ok(!('error' in r));
    if (!('error' in r)) assert.equal(r.mimeType, 'image/png');
  });

  it('refuses a file that is not an image, whatever type it claims (a PDF, a text file, zeros)', () => {
    const pdf = [0x25, 0x50, 0x44, 0x46, 0x2d];
    for (const bytes of [pdf, [0x68, 0x65, 0x6c, 0x6c, 0x6f], [0, 0, 0, 0]]) {
      const r = readImage({ imageBase64: b64(bytes), mimeType: 'image/jpeg' });
      assert.ok('error' in r);
      if ('error' in r) assert.match(r.error, /not a JPEG, PNG or WebP/);
    }
  });

  it('keeps refusing the cases it always refused', () => {
    assert.ok('error' in readImage({}));
    assert.ok('error' in readImage({ imageBase64: 'not base64 at all !!!' }));
    assert.ok('error' in readImage({ imageBase64: b64(JPEG), mimeType: 'application/x-msdownload' }));
  });
});

describe('withTimeout', () => {
  it('passes a result that arrives in time', async () => {
    assert.equal(await withTimeout(Promise.resolve(7), 200), 7);
  });

  it('passes the error of the work itself', async () => {
    await assert.rejects(withTimeout(Promise.reject(new Error('gemini said no')), 200), /gemini said no/);
  });

  it('gives up on an answer that does not arrive', async () => {
    const never = new Promise<number>(() => {});
    await assert.rejects(withTimeout(never, 20), (e: unknown) => e instanceof OcrTimeoutError);
  });
});

// Through the whole application (auth, role gate, per-user limit, body parser, then the route): what reaches the paid vision call
describe('POST /api/ocr/* through the application', () => {
  const driverToken = fakeJwt();
  let srv: Awaited<ReturnType<typeof listen>>;
  before(async () => {
    const db = fakeSupabase({
      users: { [driverToken]: { id: uuid(4) } },
      tables: { driver: [{ auth_user_id: uuid(4), driver_id: uuid(14), account_status: 'Verified', contact_number: '+639170000004', full_name: 'Driver' }] },
    });
    srv = await listen(createApp({ auth: createAuth({ supabase: db as any }), env: { NODE_ENV: 'test' } }));
  });
  after(async () => { await srv.close(); });

  it('a text file that claims to be a JPEG is refused with 400 before any paid call', async () => {
    const r = await call(`${srv.url}/api/ocr/license`, { token: driverToken, body: { imageBase64: Buffer.from('this is not a picture at all, it is text').toString('base64'), mimeType: 'image/jpeg' } });
    assert.equal(r.status, 400);
    assert.match(r.json.error, /not a JPEG, PNG or WebP/);
  });

  it('a real image gets past the check (here the vision service is not configured, so the answer is its own 400, not the file check)', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(64).fill(7)]).toString('base64');
    const r = await call(`${srv.url}/api/ocr/license`, { token: driverToken, body: { imageBase64: png, mimeType: 'image/jpeg' } });
    assert.ok(!/not a JPEG, PNG or WebP/.test(r.json?.error ?? ''), `the file check refused a real PNG: ${JSON.stringify(r.json)}`);
    assert.notEqual(r.status, 401);
    assert.notEqual(r.status, 403);
  });
});
