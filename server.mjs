import http from 'node:http';
import next from 'next';
import { WebSocketServer } from 'ws';
import { loadEnv } from './lib/env.mjs';

loadEnv();

const { verifyToken, parseCookies } = await import('./lib/tokens.mjs');
const { getAuthSecret, getStateForUser } = await import('./api/state.mjs');

const dev = process.argv.includes('dev') || process.env.NODE_ENV === 'development';
const port = Number(process.env.PORT) || 4173;
const hostname = process.env.HOST || '127.0.0.1';

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();
await app.prepare();

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error('[http] request error:', err && err.message ? err.message : err);
    if (!res.headersSent) res.statusCode = 500;
    res.end('Internal server error');
  });
});

/* ------------------------------------------------------------------ */
/* WebSocket hub: live staff snapshots on /ws (cookie authenticated)   */
/* ------------------------------------------------------------------ */

const wss = new WebSocketServer({ noServer: true });
const clients = new Set();
let pushing = false;
let pushAgain = false;

async function pushAll() {
  if (!clients.size) return;
  if (pushing) { pushAgain = true; return; }
  pushing = true;
  try {
    const userIds = new Set();
    for (const c of clients) userIds.add(c.userId);
    for (const userId of userIds) {
      let state = null;
      try {
        state = await getStateForUser(userId);
      } catch (err) {
        console.error('[ws] state build failed:', err && err.message ? err.message : err);
      }
      for (const c of [...clients]) {
        if (c.userId !== userId) continue;
        if (!state) {
          try { c.ws.close(4001, 'unauthorized'); } catch { /* ignore */ }
          clients.delete(c);
          continue;
        }
        try { c.ws.send(JSON.stringify({ type: 'snapshot', data: state })); } catch { /* ignore */ }
      }
    }
  } finally {
    pushing = false;
    if (pushAgain) {
      pushAgain = false;
      pushAll().catch(() => {});
    }
  }
}

globalThis.__ovPush = () => { pushAll().catch(() => {}); };

async function authenticateUpgrade(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies.ov_session;
  if (!token) return null;
  const secret = await getAuthSecret();
  const payload = verifyToken(token, secret);
  if (!payload || payload.t !== 'staff' || typeof payload.uid !== 'string') return null;
  return payload.uid;
}

server.on('upgrade', async (req, socket, head) => {
  try {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname !== '/ws') { socket.destroy(); return; }
    const userId = await authenticateUpgrade(req);
    if (!userId) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const client = { ws, userId };
      clients.add(client);
      ws.on('close', () => clients.delete(client));
      ws.on('error', () => clients.delete(client));
      ws.on('message', (buf) => {
        if (String(buf) === 'ping') { try { ws.send('{"type":"pong"}'); } catch { /* ignore */ } }
      });
      getStateForUser(userId)
        .then((state) => {
          if (state) {
            try { ws.send(JSON.stringify({ type: 'snapshot', data: state })); } catch { /* ignore */ }
          } else {
            try { ws.close(4001, 'unauthorized'); } catch { /* ignore */ }
          }
        })
        .catch(() => { try { ws.close(1011, 'error'); } catch { /* ignore */ } });
    });
  } catch {
    try { socket.destroy(); } catch { /* ignore */ }
  }
});

// Keep idle proxies from dropping long-lived WebSocket connections.
const heartbeat = setInterval(() => {
  for (const c of clients) {
    if (c.ws.readyState === 1) {
      try { c.ws.send(JSON.stringify({ type: 'heartbeat', at: Date.now() })); } catch { /* ignore */ }
    }
  }
}, 25000);
heartbeat.unref?.();

server.listen(port, hostname, () => {
  console.log(`OBLIVION VIEW WEB is running at http://${hostname}:${port}`);
  console.log(`  Staff login:  http://${hostname}:${port}/login`);
  console.log(`  REST API:     http://${hostname}:${port}/api`);
  console.log(`  WebSocket:    ws://${hostname}:${port}/ws`);
});

function shutdown() {
  clearInterval(heartbeat);
  for (const c of clients) { try { c.ws.close(1001, 'shutdown'); } catch { /* ignore */ } }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 800).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
