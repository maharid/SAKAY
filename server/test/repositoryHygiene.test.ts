// What must never be committed: environment files with values (only the .env.example templates are tracked), database diagnostics (they can
// hold rows copied from a database) and private keys. The public anon key is not a secret, but no source file needs one either
// (scriptGuards.test.ts). Reads the Git index and the ignore rules only.
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const git = (...args: string[]) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const APPS = ['passenger-pwa', 'driver-pwa', 'toda-portal', 'lgu-portal'];

/**
 * A postgres address of a Supabase project with a password in it. The password may hold any character but spaces and quotes (it did once,
 * with symbols). Placeholders ([YOUR-PASSWORD], <password>, ${...}) and the short made-up passwords of the tests do not count.
 */
const DATABASE_PASSWORD = /postgres(?:ql)?:\/\/[^\s'"`:/]+:(?![[<]|\$\{)[^\s'"`]{8,}@[^\s'"`]*supabase\.(co|com)/;

/** tracked files, and untracked ones that a `git add` would take */
const candidates = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter((f) => f && existsSync(path.join(REPO, f)));

describe('sensitive files stay out of Git', () => {
  it('env files (and their backups) and database reports are ignored', () => {
    const mustIgnore = [
      ...[...APPS.map((a) => `apps/${a}`), 'server'].flatMap((dir) => [`${dir}/.env`, `${dir}/.env.live-backup`, `${dir}/.env.local`, `${dir}/.env.production`]),
      '.env', 'apps/passenger-pwa/db_health_report.json', 'db_health_report.json', 'server/db_health_report-2026.json',
    ];
    for (const file of mustIgnore) {
      assert.equal(spawnSync('git', ['check-ignore', '-q', '--no-index', file], { cwd: REPO }).status, 0, `${file} is not ignored`);
    }
  });

  it('none of them is tracked, staged or waiting to be added', () => {
    assert.ok(candidates.length > 500);
    const envFiles = candidates.filter((f) => /(^|\/)\.env($|\.)|\.env$/.test(f) && !f.endsWith('.env.example'));
    assert.deepEqual(envFiles, []);
    assert.deepEqual(candidates.filter((f) => /(^|\/)db_[^/]*report[^/]*\.json$/.test(f)), []);
    // --diff-filter=d: a staged REMOVAL of such a file is exactly what is wanted, so removals are not counted
    const staged = git('diff', '--cached', '--name-only', '--diff-filter=d').split('\n').filter((f) => /\.env($|\.)(?!example)|db_[^/]*report/.test(f));
    assert.deepEqual(staged, []);
  });

  it('the env templates hold no key or password', () => {
    for (const file of candidates.filter((f) => f.endsWith('.env.example'))) {
      for (const line of readFileSync(path.join(REPO, file), 'utf8').split(/\r?\n/)) {
        const assignment = /^([A-Z0-9_]*(KEY|SECRET|PASSWORD|TOKEN)[A-Z0-9_]*)=(.*)$/.exec(line);
        if (assignment) assert.ok(/^(|your-[a-z-]+)$/.test(assignment[3].trim()), `${file}: ${assignment[1]} has a value`);
      }
    }
  });

  it('the database-password check sees symbols in a password and ignores placeholders', () => {
    const address = (password: string) => `postgresql://postgres:${password}@db.bbbbbbbbbbbbbbbbbbbb.supabase.co:5432/postgres`;
    for (const password of ['Made-Up-Pass-1', 'Made$Up@Pass#1', 'made%24up%40pass']) assert.ok(DATABASE_PASSWORD.test(address(password)), password);
    for (const password of ['[YOUR-PASSWORD]', '<password>', '${password}', 'x', 'made-up']) assert.ok(!DATABASE_PASSWORD.test(address(password)), password);
  });

  it('no file carries a private key or a database password', () => {
    const roleOf = (jwt: string) => {
      try { return (JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8')) as { role?: string }).role; } catch { return undefined; }
    };
    for (const file of candidates) {
      const full = path.join(REPO, file);
      if (/\.(png|jpe?g|webp|gif|ico|woff2?|ttf|docx|xlsx|pdf|mp4|webm)$/i.test(file) || statSync(full).size > 5 * 1024 * 1024) continue;
      const text = readFileSync(full, 'utf8');
      assert.ok(!/sb_secret_[A-Za-z0-9_-]{20,}/.test(text), `${file}: Supabase secret key`);
      assert.ok(!/-----BEGIN [A-Z ]*PRIVATE KEY-----\s*[A-Za-z0-9+/]{40,}/.test(text), `${file}: private key`);
      assert.ok(!/AIza[0-9A-Za-z_-]{35}/.test(text), `${file}: Google API key`);
      for (const jwt of text.match(/eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{20,}/g) ?? []) {
        assert.notEqual(roleOf(jwt), 'service_role', `${file}: service-role key`);
      }
      // a database address with a real password
      assert.ok(!DATABASE_PASSWORD.test(text), `${file}: database password`);
    }
  });
});
