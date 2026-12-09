import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = import.meta.dirname;
const ETHERS = path.join(ROOT, 'node_modules', 'ethers', 'dist', 'ethers.min.js');
const FONT = path.join(ROOT, 'node_modules', '@fontsource-variable', 'dm-sans', 'files',
  'dm-sans-latin-wght-normal.woff2');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

export function fileFor(pathname, deployments) {
  if (pathname === '/' || pathname === '/index.html')
    return path.join(ROOT, 'index.html');
  if (pathname === '/styles.css')
    return path.join(ROOT, 'styles.css');
  if (pathname === '/vendor/ethers.js')
    return ETHERS;
  if (pathname === '/fonts/dm-sans.woff2')
    return FONT;
  if (/^\/src\/[a-z0-9-]+\.js$/.test(pathname))
    return path.join(ROOT, pathname);

  const deployment = pathname.match(/^\/deployments\/(31337|11155111)\.json$/);
  return deployment ? path.join(deployments, `${deployment[1]}.json`) : null;
}

export function createApp(
  deployments = process.env.DEPLOYMENTS_DIR ?? path.join(ROOT, '..', 'deployments'),
) {
  return createServer(async (req, res) => {
    const file = fileFor(new URL(req.url, 'http://localhost').pathname, deployments);
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? ''))
      return res.writeHead(403).end('Forbidden');
    if (req.method !== 'GET' && req.method !== 'HEAD')
      return res.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
    if (!file) return res.writeHead(404).end('Not found');
    try {
      const body = await readFile(file);
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(file)],
        'Content-Security-Policy': CSP,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });
}

if (process.argv[1] === import.meta.filename) {
  if (!existsSync(ETHERS)) {
    console.error('ethers is missing: run npm ci in the frontend folder first.');
    process.exit(1);
  }
  const port = Number(process.env.PORT ?? 5173);
  createApp().listen(port, '127.0.0.1', () =>
    console.log(`TrustEscrow DApp: http://127.0.0.1:${port}`),
  );
}
