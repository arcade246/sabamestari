// Kaksinpelin palvelin lähiverkkoon: jakaa pelin sivun ja pitää ottelun käynnissä. Käynnistys: npm run duel
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { Room, type Link } from '../src/room.ts';

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const PORT = Number(option('portti') ?? 5200), HOST = option('osoite') ?? '0.0.0.0', DEV = 5199;
const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.ogg': 'audio/ogg' };

/** Vain oma kone ja lähiverkko. */
const local = (address = '') => /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address.replace(/^::ffff:/, '')) || /^(::1$|f[cd]|fe[89ab])/i.test(address);

const http = createServer(async (req, res) => {
  if (!local(req.socket.remoteAddress)) { res.writeHead(403).end(); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  let path: string;
  try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  const file = normalize(join(DIST, path === '/' ? 'index.html' : path));
  if (!file.startsWith(DIST + sep) || !TYPES[extname(file)]) { res.writeHead(404).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }).end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(404).end(); }
});

/** Yhteyden saa avata vain pelin oma sivu, ei muu selaimessa auki oleva sivusto. */
const allowed = (origin: string | undefined, host: string | undefined) => {
  try { const o = new URL(origin ?? ''); return o.host === host || (['localhost', '127.0.0.1'].includes(o.hostname) && o.port === String(DEV)); } catch { return false; }
};
const urls = HOST === '0.0.0.0' ? Object.values(networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal && local(n.address)).map((n) => `http://${n!.address}:${PORT}`) : [];
const room = new Room(urls);
const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 16_384, perMessageDeflate: { threshold: 512, zlibDeflateOptions: { level: 1 } },
  verifyClient: ({ origin, req }: { origin: string; req: import('node:http').IncomingMessage }) => local(req.socket.remoteAddress) && allowed(origin, req.headers.host) && wss.clients.size < 8 });
const heard = new Map<WebSocket, number>();
wss.on('connection', (ws) => {
  const link: Link = { send: (s) => { if (ws.readyState === ws.OPEN) ws.send(s); }, backlog: () => ws.bufferedAmount, close: () => ws.close() };
  heard.set(ws, Date.now());
  ws.on('pong', () => heard.set(ws, Date.now()));
  ws.on('message', (data, binary) => { heard.set(ws, Date.now()); if (!binary) room.message(link, data.toString()); });
  ws.on('error', () => {});
  ws.on('close', () => { heard.delete(ws); room.drop(link); });
});
// Hävinnyt yhteys huomataan muutamassa sekunnissa
setInterval(() => { for (const ws of wss.clients) if (Date.now() - (heard.get(ws) ?? 0) > 6000) ws.terminate(); else ws.ping(); }, 2000);

let last = performance.now();
setInterval(() => { const now = performance.now(); room.tick(Math.min(0.25, (now - last) / 1000)); last = now; }, 4);

const failed = (e: NodeJS.ErrnoException) => { console.error(e.code === 'EADDRINUSE' ? `Portti ${PORT} on jo käytössä. Onko palvelin jo käynnissä?` : e.message); process.exit(1); };
http.on('error', failed); wss.on('error', failed);
http.listen(PORT, HOST, () => {
  console.log(`\nSäbämestarin kaksinpeli on käynnissä.\n\n  Tällä koneella:    http://localhost:${PORT}`);
  for (const u of urls) console.log(`  Toisella koneella: ${u}`);
  console.log('\nValitse molemmilla koneilla päävalikosta Kaksinpeli.\nLopeta painamalla Ctrl+C.\n');
});
