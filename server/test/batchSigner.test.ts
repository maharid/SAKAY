import assert from 'node:assert/strict';
import { test } from 'node:test';

import { batchStorageSigner } from '../../packages/shared/src/utils/storageUrls';

// Storage that holds some files per bucket, and counts the signing requests it gets
const storage = (files: Record<string, string[]>) => {
  const asked: Array<[string, string[]]> = [];
  return {
    asked,
    client: {
      storage: {
        from: (bucket: string) => ({
          createSignedUrls: async (paths: string[]) => {
            asked.push([bucket, paths]);
            return { error: null, data: paths.map((path) => ((files[bucket] ?? []).includes(path) ? { path, signedUrl: `signed:${bucket}/${path}`, error: null } : { path, signedUrl: null, error: 'Object not found' })) };
          },
        }),
      },
    },
  };
};

test('files asked for together are signed with one request per bucket', async () => {
  const s = storage({ licenses: ['a/front.jpg', 'b/front.jpg'], permits: ['a/mtop.jpg'] });
  const sign = batchStorageSigner(s.client);
  const urls = await Promise.all([sign(['licenses'], 'a/front.jpg'), sign(['permits'], 'a/mtop.jpg'), sign(['licenses'], 'b/front.jpg')]);
  assert.deepEqual(urls, ['signed:licenses/a/front.jpg', 'signed:permits/a/mtop.jpg', 'signed:licenses/b/front.jpg']);
  assert.deepEqual(s.asked, [['licenses', ['a/front.jpg', 'b/front.jpg']], ['permits', ['a/mtop.jpg']]]);
});

test('a file missing from the first bucket is looked for in the next, and nothing is made up', async () => {
  const s = storage({ licenses: ['a/selfie.jpg'] });
  const sign = batchStorageSigner(s.client);
  const urls = await Promise.all([sign(['selfies', 'licenses'], 'a/selfie.jpg'), sign(['selfies', 'licenses'], 'b/selfie.jpg'), sign(['licenses'], null)]);
  assert.deepEqual(urls, ['signed:licenses/a/selfie.jpg', null, null]);
  assert.deepEqual(s.asked.map(([bucket]) => bucket), ['selfies', 'licenses']);
});

test('a failed request leaves the files without a link instead of failing the screen', async () => {
  const sign = batchStorageSigner({ storage: { from: () => ({ createSignedUrls: async () => { throw new Error('network'); } }) } });
  assert.deepEqual(await Promise.all([sign(['licenses'], 'a/front.jpg'), sign(['licenses'], 'b/front.jpg')]), [null, null]);
});
