import type { Server } from 'node:http';

/**
 * How the server starts, stays up and stops (the audit's "reliability" pass). Kept out of index.ts so a test can drive it with a fake server and process.
 *
 *  - keep-alive: Node closes an idle connection after 5 s; the hosting proxy keeps connections longer and then sends a request down one that was just closed, which
 *    is a random 502. The server keeps its connections longer than the proxy does.
 *  - a request that is received too slowly (a stalled phone upload) is cut off after two minutes instead of holding a connection for Node's default five.
 *  - a stray rejected promise is logged (message only, never the request or its data) instead of ending the process; a thrown error nobody caught is logged
 *    and the process exits so the host starts a clean one.
 *  - SIGTERM (a deploy, or the free plan putting the service to sleep): stop taking connections, let the requests in flight finish, then exit; after a grace
 *    period exit anyway.
 */

export const KEEP_ALIVE_MS = 65_000;
export const HEADERS_TIMEOUT_MS = 66_000;
export const REQUEST_TIMEOUT_MS = 120_000;
export const SHUTDOWN_GRACE_MS = 10_000;

type ProcessLike = Pick<NodeJS.Process, 'on'>;

export interface LifecycleOptions {
  proc?: ProcessLike;
  exit?: (code: number) => void;
  log?: (message: string) => void;
  graceMs?: number;
}

export interface Lifecycle {
  /** Stop taking connections, let the requests in flight finish, then exit (0), or exit (1) after the grace period */
  shutdown: (reason: string) => void;
}

export function hardenServer(server: Server, options: LifecycleOptions = {}): Lifecycle {
  const proc: ProcessLike = options.proc ?? process;
  const exit = options.exit ?? ((code: number) => process.exit(code));
  const log = options.log ?? ((message: string) => console.error(message));
  const graceMs = options.graceMs ?? SHUTDOWN_GRACE_MS;

  server.keepAliveTimeout = KEEP_ALIVE_MS;
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.requestTimeout = REQUEST_TIMEOUT_MS;

  let closing = false;
  const shutdown = (reason: string): void => {
    if (closing) return;
    closing = true;
    console.log(`[Server] shutting down (${reason})`);
    const timer = setTimeout(() => { log('[Server] requests still running after the grace period, exiting anyway'); exit(1); }, graceMs);
    timer.unref?.();
    server.close(() => { clearTimeout(timer); exit(0); });
    server.closeIdleConnections?.();
  };

  proc.on('SIGTERM', () => shutdown('SIGTERM'));
  proc.on('SIGINT', () => shutdown('SIGINT'));
  proc.on('unhandledRejection', (reason: unknown) => {
    log(`[Server] unhandled rejection: ${reason instanceof Error ? reason.message : String(reason)}`);
  });
  proc.on('uncaughtException', (error: Error) => {
    log(`[Server] uncaught exception: ${error.message}`);
    shutdown('uncaughtException');
  });

  return { shutdown };
}
