import {
  parseEth,
  ZERO_HASH,
  actionsFor,
  validateDraft,
  validHash,
  sameAddress,
} from './model.js';
export const DEMO_ACCOUNTS = Object.freeze({
  client: '0x' + '1'.repeat(40),
  freelancer: '0x' + '2'.repeat(40),
  arbitrator: '0x' + '3'.repeat(40),
  outsider: '0x' + '4'.repeat(40),
});
export const isDemoAccount = (address) =>
  Object.values(DEMO_ACCOUNTS).some((account) => sameAddress(account, address));
// In-memory simulation only; never used as a fallback for a failed live call.
export class DemoService {
  constructor() {
    this.reset();
  }
  reset() {
    this.now = BigInt(Math.floor(Date.now() / 1000));
    this.account = DEMO_ACCOUNTS.client;
    this.balances = new Map(Object.values(DEMO_ACCOUNTS).map((a) => [a, 0n]));
    this.jobs = [];
    this.history = [];
  }
  setAccount(role) {
    this.account = DEMO_ACCOUNTS[role];
  }
  advance(seconds = 8n * 86400n) {
    this.now += seconds;
  }
  async snapshot() {
    return {
      jobs: this.jobs.map((j) => ({
        ...j,
      })),
      balance: this.balances.get(this.account) ?? 0n,
      now: this.now,
    };
  }
  credit(address, amount) {
    this.balances.set(address, (this.balances.get(address) ?? 0n) + amount);
  }
  async transact(method, jobId, payload = {}) {
    if (method === 'createJob') {
      const errors = validateDraft(payload, this.account, this.now);
      if (Object.keys(errors).length)
        throw new Error(Object.values(errors).join(' '));
      if (!isDemoAccount(payload.freelancer) || !isDemoAccount(payload.arbitrator))
        throw new Error('Freelancer and arbitrator must be demo accounts.');
      this.jobs.unshift({
        id: String(this.jobs.length),
        title: payload.title.trim(),
        client: this.account,
        freelancer: payload.freelancer,
        arbitrator: payload.arbitrator,
        amount: parseEth(payload.amount),
        deliveryDeadline: BigInt(payload.deliveryDeadline),
        reviewPeriod: BigInt(payload.reviewPeriod),
        reviewDeadline: 0n,
        disputeDeadline: 0n,
        workHash: ZERO_HASH,
        state: 0,
      });
    } else if (method === 'withdraw') {
      if ((this.balances.get(this.account) ?? 0n) === 0n)
        throw new Error('No withdrawable credit.');
      this.balances.set(this.account, 0n);
    } else {
      const job = this.jobs.find((j) => j.id === String(jobId));
      if (!job || !actionsFor(job, this.account, this.now).some((a) => a.method === method && a.enabled))
        throw new Error(
          'This action is not available for this account, state or deadline.',
        );
      switch (method) {
        case 'acceptJob':
          job.state = 1;
          break;
        case 'submitWork':
          if (!validHash(payload.workHash))
            throw new Error('Enter a non-zero bytes32 hash.');
          job.state = 2;
          job.workHash = payload.workHash;
          job.reviewDeadline = this.now + job.reviewPeriod;
          break;
        case 'approveWork':
        case 'claimAfterDeadline':
          job.state = 3;
          this.credit(job.freelancer, job.amount);
          break;
        case 'cancelJob':
        case 'refundExpiredJob':
          job.state = 4;
          this.credit(job.client, job.amount);
          break;
        case 'openDispute':
          job.state = 5;
          job.disputeDeadline = this.now + 7n * 86400n;
          break;
        case 'resolveDispute': {
          const amount = parseEth(payload.freelancerAmount);
          if (amount > job.amount)
            throw new Error('Allocation cannot exceed the deposit.');
          this.credit(job.freelancer, amount);
          this.credit(job.client, job.amount - amount);
          job.state = 6;
          break;
        }
        default:
          throw new Error('Unknown demo action.');
      }
    }
    const entry = {
      method,
      jobId,
      account: this.account,
      time: this.now,
    };
    this.history.unshift(entry);
    return entry;
  }
}
