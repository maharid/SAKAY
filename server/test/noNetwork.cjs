// Preloaded (node --require) into the child processes of scriptGuards.test.ts. Any attempt to reach a network ends the process with a
// marker, so a script that fails to refuse can still never reach a real database from a test. Local pipes (used by tsx) stay open.
'use strict';
const net = require('node:net');
const tls = require('node:tls');
const dns = require('node:dns');
const nodeModule = require('node:module');

const stop = (what) => { process.stderr.write(`NETWORK_ATTEMPT ${what}\n`); process.exit(97); };

const isPipe = (first) => {
  const value = Array.isArray(first) ? first[0] : first;
  if (typeof value === 'string') return Number.isNaN(Number(value));
  return Boolean(value && typeof value === 'object' && value.path);
};
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  if (!isPipe(args[0])) stop('socket');
  return connect.apply(this, args);
};
tls.connect = () => stop('tls');
dns.lookup = () => stop('dns');
dns.promises.lookup = async () => stop('dns');
globalThis.fetch = async () => stop('fetch');
nodeModule.syncBuiltinESMExports();
