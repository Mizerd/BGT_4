import {
  createServer as httpServer,
} from 'node:http';
import {
  readFile,
  realpath,
} from 'node:fs/promises';
import {
  fileURLToPath,
} from 'node:url';
import path from 'node:path';
import {
  RELEASE,
} from './src/version.js';
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};
export function createServer() {
  return httpServer(async (req, res) => {
    const host = req.headers.host ?? '';
    if (!/^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(host)) {
      res.writeHead(403);
      res.end('Only localhost access is allowed.');
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, {
        Allow: 'GET, HEAD',
      });
      res.end('Method not allowed');
      return;
    }
    let pathname;
    try {
      pathname = decodeURIComponent(
        new URL(req.url, 'http://127.0.0.1').pathname,
      );
    } catch {
      res.writeHead(400);
      res.end('Bad URL');
      return;
    }
    if (pathname === '/') pathname = '/index.html';
    if (!['/index.html', '/styles.css'].includes(pathname) && !/^\/src\/[a-z0-9-]+\.js$/.test(pathname)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    try {
      const target = await realpath(path.join(ROOT, pathname.slice(1))),
        base = await realpath(ROOT);
      if (!target.startsWith(base + path.sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const body = await readFile(target);
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(target)],
        'Content-Length': body.length,
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 500);
      res.end(error.code === 'ENOENT' ? 'Not found' : 'Unable to read asset');
    }
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 5173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('PORT must be 1-65535.');
    process.exitCode = 1;
  } else {
    const server = createServer();
    server.on('error', (e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
    server.listen(port, '127.0.0.1', () =>
      console.log(
        `TrustEscrow ${RELEASE}: http://127.0.0.1:${port}\nInteractive simulation only; no wallet or blockchain calls.`,
      ),
    );
    process.on('SIGINT', () => server.close());
    process.on('SIGTERM', () => server.close());
  }
}
