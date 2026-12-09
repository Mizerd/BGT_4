import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { get } from 'node:http';
import { createApp, fileFor } from '../server.js';

async function withServer(run) {
  const dir = await mkdtemp(path.join(tmpdir(), 'deployments-'));
  await writeFile(path.join(dir, '31337.json'), JSON.stringify({ chainId: 31337 }));
  const server = createApp(dir).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

test('only the app files, ethers, the font and the two deployment files are served', () => {
  assert.match(fileFor('/', '/d'), /index\.html$/);
  assert.match(fileFor('/src/app.js', '/d'), /src\/app\.js$/);
  assert.match(fileFor('/src/i18n.js', '/d'), /src\/i18n\.js$/);
  assert.match(fileFor('/vendor/ethers.js', '/d'), /ethers\.min\.js$/);
  assert.match(fileFor('/fonts/dm-sans.woff2', '/d'), /dm-sans-latin-wght-normal\.woff2$/);
  assert.equal(fileFor('/deployments/11155111.json', '/d'), '/d/11155111.json');
  for (const pathname of [
    '/package.json',
    '/server.js',
    '/deployments/1.json',
    '/src/../server.js',
    '/src/App.js',
    '/node_modules/ethers/package.json',
  ]) {
    assert.equal(fileFor(pathname, '/d'), null, pathname);
  }
});

test('pages get a strict content security policy', () =>
  withServer(async (url) => {
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(
      response.headers.get('content-security-policy'),
      /script-src 'self';.*connect-src 'self'/,
    );
  }));

test('deployment files, the ethers bundle and the font are served with the right type', () =>
  withServer(async (url) => {
    const deployment = await fetch(`${url}/deployments/31337.json`);
    assert.deepEqual(await deployment.json(), { chainId: 31337 });
    assert.equal((await fetch(`${url}/deployments/11155111.json`)).status, 404);
    const ethers = await fetch(`${url}/vendor/ethers.js`);
    assert.match(ethers.headers.get('content-type'), /javascript/);
    assert.match(await ethers.text(), /6\.17\.0/);
    const font = await fetch(`${url}/fonts/dm-sans.woff2`);
    assert.equal(font.headers.get('content-type'), 'font/woff2');
  }));

test('other hosts, methods and paths are refused', () =>
  withServer(async (url) => {
    assert.equal((await fetch(url, { method: 'POST' })).status, 405);
    assert.equal((await fetch(`${url}/package.json`)).status, 404);
    const status = await new Promise((resolve) =>
      get(url, { headers: { host: 'evil.example' } }, (res) => resolve(res.statusCode)),
    );
    assert.equal(status, 403);
  }));
