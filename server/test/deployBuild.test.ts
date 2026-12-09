// What Render needs (cd server && npm install && npm run build, then npm start). Both rules broke a deploy once, and neither is caught by
// `npm run dev` or by the other tests, which run the TypeScript sources through tsx.
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(SERVER, 'src');

describe('the deployed build', () => {
  it('every relative import names the compiled file (.js): `node dist/index.js` does not guess extensions', () => {
    const wrong: string[] = [];
    let seen = 0;
    for (const entry of readdirSync(SRC, { recursive: true }) as string[]) {
      if (!entry.endsWith('.ts')) continue;
      const file = path.join(SRC, entry);
      for (const match of readFileSync(file, 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)['"](\.{1,2}\/[^'"]+)['"]/gm)) {
        seen += 1;
        const spec = match[1];
        if (!spec.endsWith('.js') || !existsSync(path.resolve(path.dirname(file), spec.replace(/\.js$/, '.ts')))) wrong.push(`${entry}: ${spec}`);
      }
    }
    assert.ok(seen > 50, `only ${seen} imports found`);
    assert.deepEqual(wrong, []);
  });

  it('the compiler and its types are dependencies: with NODE_ENV=production npm install leaves devDependencies out', () => {
    const { dependencies } = JSON.parse(readFileSync(path.join(SERVER, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    for (const name of ['typescript', '@types/node', '@types/express', '@types/cors']) assert.ok(dependencies[name], `${name} is not in dependencies`);
  });
});
