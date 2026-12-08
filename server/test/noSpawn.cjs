// Preloaded with noNetwork.cjs where a test must not even START another program: the Supabase CLI has its own network access.
'use strict';
const childProcess = require('node:child_process');
const nodeModule = require('node:module');

const stop = () => { process.stderr.write('SPAWN_ATTEMPT\n'); process.exit(98); };
for (const name of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) childProcess[name] = stop;
nodeModule.syncBuiltinESMExports();
