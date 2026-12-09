import { BrowserProvider, Contract, getAddress, keccak256 } from '/vendor/ethers.js';
import { NETWORKS } from './model.js';
import { t } from './i18n.js';

export const ethereum = window.ethereum;
export const provider = ethereum
  ? new BrowserProvider(ethereum, 'any', { cacheTimeout: -1, pollingInterval: 2000 })
  : null;

export const toAccount = (accounts) => (accounts[0] ? getAddress(accounts[0]) : null);

export async function walletState() {
  const [chainId, accounts] = await Promise.all([
    ethereum.request({ method: 'eth_chainId' }),
    ethereum.request({ method: 'eth_accounts' }),
  ]);
  return { chainId: Number(chainId), account: toAccount(accounts) };
}

export async function connect() {
  return toAccount(await ethereum.request({ method: 'eth_requestAccounts' }));
}

export async function reconnect() {
  await ethereum.request({ method: 'wallet_requestPermissions', params: [{ eth_accounts: {} }] });
  return walletState();
}

export async function switchNetwork(chainId) {
  const { params } = NETWORKS[chainId];
  try {
    await ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: params.chainId }],
    });
  } catch (error) {
    if (error.code !== 4902 || !params.rpcUrls) throw error;
    await ethereum.request({ method: 'wallet_addEthereumChain', params: [params] });
  }
}

export async function openContract(chainId) {
  const response = await fetch(`/deployments/${chainId}.json`, { cache: 'no-store' });
  if (!response.ok)
    throw new Error(
      `Escrow not deployed on this network: deployments/${chainId}.json was not found. ${chainId === 31337 ? 'Run npm run deploy:local in the project folder.' : ''}`,
    );
  const deployment = await response.json();
  if (deployment.chainId !== chainId || !Array.isArray(deployment.abi))
    throw new Error(`deployments/${chainId}.json is not a valid deployment file.`);
  const code = await provider.getCode(deployment.address);
  if (code === '0x')
    throw new Error(
      `Escrow not deployed on this network: no TrustEscrow code at ${deployment.address}. Deploy it again (npm run deploy:local) and reload.`,
    );
  if (deployment.runtimeCodeHash && keccak256(code) !== deployment.runtimeCodeHash)
    throw new Error('The TrustEscrow code on this network does not match the deployment file.');
  return new Contract(deployment.address, deployment.abi, provider);
}

export async function readState(contract, account) {
  const block = await provider.getBlock('latest');
  const at = { blockTag: block.number };
  const count = await contract.jobCount(at);
  const jobs = [];
  for (let offset = 0n; offset < count; offset += 50n) {
    const page = await contract.getJobs(offset, 50n, at);
    page.forEach((job, i) => jobs.push(toJob(offset + BigInt(i), job)));
  }
  const [locked, withdrawable, credit, balance] = await Promise.all([
    contract.totalLocked(at),
    contract.totalWithdrawable(at),
    account ? contract.balances(account, at) : 0n,
    account ? provider.getBalance(account, block.number) : 0n,
  ]);
  return {
    jobs: jobs.reverse(),
    now: BigInt(block.timestamp),
    block: block.number,
    locked,
    withdrawable,
    credit,
    balance,
  };
}

function toJob(id, job) {
  return {
    id: String(id),
    client: job.client,
    freelancer: job.freelancer,
    arbitrator: job.arbitrator,
    amount: job.amount,
    deliveryDeadline: job.deliveryDeadline,
    reviewPeriod: job.reviewPeriod,
    reviewDeadline: job.reviewDeadline,
    disputeDeadline: job.disputeDeadline,
    title: job.title,
    workHash: job.workHash,
    state: Number(job.state),
  };
}

export async function send(contract, account, method, args, value, onPending) {
  const call = contract.connect(await provider.getSigner(account))[method];
  const overrides = value ? { value } : {};
  if ((await provider.getCode(contract.target)) === '0x')
    throw new Error(
      t(
        'Escrow not deployed on this network any more (was the node restarted?). Run npm run deploy:local and reload the page.',
      ),
    );
  await call.staticCall(...args, overrides);
  const tx = await call(...args, overrides);
  onPending(tx.hash);

  const receipt = await tx.wait().catch((error) => {
    if (error.code === 'TRANSACTION_REPLACED' && !error.cancelled) return error.receipt;
    throw error;
  });

  const created = receipt.logs
    .map((log) => contract.interface.parseLog(log))
    .find((event) => event?.name === 'JobCreated');
  return {
    hash: receipt.hash,
    block: receipt.blockNumber,
    jobId: created ? String(created.args.jobId) : null,
  };
}
