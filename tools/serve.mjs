// Zero-dependency static server: node tools/serve.mjs [port]
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), port = +process.argv[2] || 8080;
const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
http.createServer(async (q, s) => { try { let p = path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, p); if (!f.startsWith(root + path.sep)) throw 0; s.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(await readFile(f)); } catch { s.writeHead(404).end('Not found'); } }).listen(port, '127.0.0.1', () => console.log(`The Long Erg: http://localhost:${port}`));
