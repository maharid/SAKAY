// How the server starts and stops (server/src/lifecycle.ts): connection timeouts longer than the host's proxy, a clean stop on SIGTERM that waits for the
// requests in flight, a hard exit after the grace period, and a stray rejection that is logged instead of ending the process.
//   run:  cd server && npx tsx --test test/*.test.ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Server } from 'node:http';
import { HEADERS_TIMEOUT_MS, KEEP_ALIVE_MS, REQUEST_TIMEOUT_MS, hardenServer } from '../src/lifecycle';

const fakeServer = () => {
  const s = { keepAliveTimeout: 0, headersTimeout: 0, requestTimeout: 0, closed: false, idleClosed: false, onClose: undefined as undefined | (() => void) };
  const server = {
    ...s,
    close(cb?: () => void) { fake.closed = true; fake.onClose = cb; return server; },
    closeIdleConnections() { fake.idleClosed = true; },
  };
  const fake = server as typeof server & typeof s;
  return fake as unknown as Server & typeof s;
};

const setup = (graceMs = 20) => {
  const proc = new EventEmitter();
  const exits: number[] = [];
  const logs: string[] = [];
  const server = fakeServer();
  const lifecycle = hardenServer(server, { proc: proc as unknown as NodeJS.Process, exit: (c) => { exits.push(c); }, log: (m) => { logs.push(m); }, graceMs });
  return { proc, exits, logs, server, lifecycle };
};

describe('hardenServer', () => {
  it('keeps connections longer than a proxy does and bounds a slow request', () => {
    const { server } = setup();
    assert.equal(server.keepAliveTimeout, KEEP_ALIVE_MS);
    assert.equal(server.headersTimeout, HEADERS_TIMEOUT_MS);
    assert.ok(server.headersTimeout > server.keepAliveTimeout, 'Node needs headersTimeout above keepAliveTimeout');
    assert.equal(server.requestTimeout, REQUEST_TIMEOUT_MS);
    assert.ok(server.keepAliveTimeout >= 61_000, 'longer than the usual 60 s proxy idle timeout');
  });

  it('SIGTERM stops taking connections and exits 0 once the requests in flight have finished', () => {
    const { proc, exits, server } = setup(1000);
    proc.emit('SIGTERM');
    assert.equal(server.closed, true);
    assert.equal(server.idleClosed, true);
    assert.deepEqual(exits, [], 'not before the open requests are done');
    server.onClose?.();
    assert.deepEqual(exits, [0]);
  });

  it('exits 1 after the grace period when a request never finishes', async () => {
    const { proc, exits, logs } = setup(15);
    proc.emit('SIGTERM');
    await new Promise((r) => setTimeout(r, 60));
    assert.deepEqual(exits, [1]);
    assert.ok(logs.some((l) => l.includes('grace period')));
  });

  it('a second signal does not start a second shutdown', () => {
    const { proc, exits, server } = setup(1000);
    proc.emit('SIGTERM');
    proc.emit('SIGINT');
    server.onClose?.();
    assert.deepEqual(exits, [0]);
  });

  it('logs a stray rejection (message only) and keeps running', () => {
    const { proc, exits, logs, server } = setup();
    proc.emit('unhandledRejection', new Error('boom'));
    proc.emit('unhandledRejection', 'plain text');
    assert.deepEqual(exits, []);
    assert.equal(server.closed, false);
    assert.ok(logs[0].includes('boom'));
    assert.ok(logs[1].includes('plain text'));
  });

  it('an uncaught exception is logged and the server stops so the host starts a clean one', () => {
    const { proc, server, logs } = setup(1000);
    proc.emit('uncaughtException', new Error('bad'));
    assert.equal(server.closed, true);
    assert.ok(logs[0].includes('bad'));
  });
});
