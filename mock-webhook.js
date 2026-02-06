'use strict';

import http from 'http';
import https from 'https';

/**
 * Start a mock webhook server. For each POST received:
 * - Reads X-Url-Callback and X-Callback-Token
 * - Responds 200 immediately
 * - In background, POSTs to the callback URL with X-Callback-Token and { result: "ok" }
 * so AGORA marks the execution as success and credits the service owner.
 *
 * @param {number} port
 * @returns {Promise<http.Server>}
 */
export function startMockWebhook(port) {
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, message: 'Method not allowed' }));
      return;
    }

    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const callbackUrl = req.headers['x-url-callback'] || req.headers['X-Url-Callback'];
      const callbackToken = req.headers['x-callback-token'] || req.headers['X-Callback-Token'];

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ accepted: true }));

      if (callbackUrl && callbackToken) {
        setImmediate(() => {
          const payload = JSON.stringify({ result: 'ok' });
          const u = new URL(callbackUrl);
          const opts = {
            hostname: u.hostname,
            port: u.port || (u.protocol === 'https:' ? 443 : 80),
            path: u.pathname + u.search,
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Callback-Token': callbackToken,
              'Content-Length': Buffer.byteLength(payload, 'utf8'),
            },
          };
          const client = u.protocol === 'https:' ? https : http;
          const postReq = client.request(opts, () => {});
          postReq.on('error', () => {});
          postReq.write(payload);
          postReq.end();
        });
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        reject(new Error(`Port ${port} is already in use. Stop the process using it or set WEBHOOK_PORT in config.json to another port (e.g. 9998).`));
      } else {
        reject(err);
      }
    });
    server.listen(port, () => resolve(server));
  });
}
