const https = require('node:https');
const net = require('node:net');
const fs = require('node:fs');

const [keyFile, certFile, mode] = process.argv.slice(2);
const server = https.createServer({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) }, (req, res) => {
  req.resume();
  req.socket.once('close', () => process.stdout.write('closed'));
  if (mode === 'pending') return;
  res.writeHead(mode === 'gone' ? 410 : 201);
  if (mode === 'headers') res.flushHeaders();
  else res.end('received');
});
server.emit('connection', new net.Socket({ fd: 3, readable: true, writable: true }));
