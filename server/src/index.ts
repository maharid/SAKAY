import { logServerEnv } from './config/env.js'; // first: loads server/.env from an explicit path before the modules below run
import { createApp } from './app.js';
import { hardenServer } from './lifecycle.js';

logServerEnv();

const PORT = process.env.PORT || 5000;

// The application (middleware order, routes, security) is built in ./app so that tests can build it with their own dependencies.
const app = createApp();

// Start listening
const server = app.listen(PORT, () => {
  console.log(`=============================================`);
  console.log(`🚀 SAKAY Admin Backend Server running on:`);
  console.log(`   ➜ Local: http://localhost:${PORT}`);
  console.log(`   ➜ Health: http://localhost:${PORT}/api/health`);
  console.log(`=============================================`);

  // The hourly SLA, expiry and strike duties are scheduled INSIDE the database (pg_cron job 'sakay-policy-sweeps', migration
  // 20261028000001): a free-plan server sleeps, and a sleeping server runs no timers. POST /api/scheduler/run-sla-checks stays for "run it now".
});

// Longer keep-alive than the host's proxy, a limit on slow requests, a clean stop on SIGTERM, and no silent death on a stray rejection (see ./lifecycle).
hardenServer(server);

export default app;
