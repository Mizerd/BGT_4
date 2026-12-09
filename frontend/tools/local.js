import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { keccak256 } from 'ethers';
import { createApp } from '../server.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const RPC = 'http://127.0.0.1:8545';
const DEPLOYMENT = path.join(ROOT, 'deployments', '31337.json');
const PORT = Number(process.env.PORT ?? 5173);
let node = null;

async function rpc(method, params = []) {
  const response = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  return (await response.json()).result;
}

async function chainId() {
  try {
    return await rpc('eth_chainId');
  } catch {
    return null;
  }
}

async function deployed() {
  if (!existsSync(DEPLOYMENT)) return false;
  const { address, runtimeCodeHash } = JSON.parse(readFileSync(DEPLOYMENT, 'utf8'));
  const code = await rpc('eth_getCode', [address, 'latest']);
  return code !== '0x' && keccak256(code) === runtimeCodeHash;
}

function startNode() {
  node = spawn(
    path.join(ROOT, 'node_modules', '.bin', 'hardhat'),
    ['node', '--hostname', '127.0.0.1'],
    {
      cwd: ROOT,
    },
  );
  let banner = '';

  node.stdout.on('data', (chunk) => {
    if (banner.split('publicly known').length > 2) return;
    banner += chunk;
    process.stdout.write(chunk);
  });

  node.stderr.pipe(process.stderr);

  node.on('exit', (code) => {
    console.error(`The Hardhat node stopped (code ${code}).`);
    process.exit(1);
  });
}

function deploy() {
  return new Promise((resolve, reject) => {
    const child = spawn('npm', ['run', 'deploy:local'], { cwd: ROOT, stdio: 'inherit' });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('Deployment failed.'))));
  });
}

async function main() {
  if (!existsSync(path.join(ROOT, 'node_modules', '.bin', 'hardhat')))
    throw new Error('Run npm --prefix frontend run setup first.');
  const id = await chainId();
  if (id && id !== '0x7a69')
    throw new Error('Port 8545 is used by a node that is not Hardhat Local.');
  if (id) console.log('Using the Hardhat node already running on 8545.');
  else startNode();
  while (!(await chainId())) await new Promise((resolve) => setTimeout(resolve, 200));
  if (await deployed()) console.log('The contract in deployments/31337.json is already deployed.');
  else await deploy();
  createApp().listen(PORT, '127.0.0.1', () =>
    console.log(`\nTrustEscrow DApp: http://127.0.0.1:${PORT} (Ctrl+C stops everything)`),
  );
}

process.on('SIGINT', () => {
  node?.removeAllListeners('exit');
  node?.kill();
  process.exit(0);
});

main().catch((error) => {
  console.error(error.message);
  node?.removeAllListeners('exit');
  node?.kill();
  process.exit(1);
});
