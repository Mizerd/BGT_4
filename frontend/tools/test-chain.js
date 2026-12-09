import { spawn } from 'node:child_process';
import { copyFile, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ContractFactory, JsonRpcProvider, keccak256 } from 'ethers';

export const ROOT = path.resolve(import.meta.dirname, '..', '..');
const ARTIFACT = path.join(ROOT, 'artifacts', 'contracts', 'TrustEscrow.sol', 'TrustEscrow.json');
const HARDHAT = path.join(ROOT, 'node_modules', '.bin', 'hardhat');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function alive(rpc) {
  try {
    await rpc.getBlockNumber();
    return true;
  } catch {
    return false;
  }
}

export async function startChain(port) {
  if (!existsSync(HARDHAT) || !existsSync(ARTIFACT))
    throw new Error('Run npm ci and npm run compile in the project folder first.');
  const url = `http://127.0.0.1:${port}`;
  const rpc = new JsonRpcProvider(url, 31337, { staticNetwork: true, cacheTimeout: -1 });
  if (await alive(rpc))
    throw new Error(`Port ${port} is already in use. Stop the other node first.`);
  const node = spawn(HARDHAT, ['node', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: ROOT,
    stdio: 'ignore',
  });
  for (let i = 0; !(await alive(rpc)); i++) {
    if (i === 300) {
      node.kill();
      throw new Error('The Hardhat node did not start.');
    }
    await sleep(100);
  }
  const dir = await mkdtemp(path.join(tmpdir(), 'trustescrow-'));
  const { abi, bytecode } = JSON.parse(await readFile(ARTIFACT, 'utf8'));
  const contract = await new ContractFactory(abi, bytecode, await rpc.getSigner(0)).deploy();
  const receipt = await contract.deploymentTransaction().wait();
  const address = await contract.getAddress();
  const deployment = {
    contractName: 'TrustEscrow',
    address,
    chainId: 31337,
    network: 'localhost',
    deploymentTransaction: receipt.hash,
    blockNumber: receipt.blockNumber,
    runtimeCodeHash: keccak256(await rpc.getCode(address)),
    abi,
  };
  await writeFile(path.join(dir, '31337.json'), JSON.stringify(deployment, null, 2));
  await copyFile(path.join(ROOT, 'deployments', '11155111.json'), path.join(dir, '11155111.json'));
  return { url, rpc, dir, accounts: await rpc.send('eth_accounts', []), stop: () => node.kill() };
}

export async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}`;
}
