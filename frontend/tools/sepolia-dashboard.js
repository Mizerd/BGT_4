import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Contract, JsonRpcProvider, formatEther } from 'ethers';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEPLOYMENT = path.join(ROOT, '..', 'deployments', '11155111.json');
const README = path.join(ROOT, 'README.md');
const RPC = process.env.SEPOLIA_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com';
const EXPLORER = 'https://sepolia.etherscan.io';
const START = '<!-- sepolia-dashboard:start -->';
const END = '<!-- sepolia-dashboard:end -->';

const STEPS = [
  ['JobCreated', 'Sukurta'],
  ['JobAccepted', 'Priimta'],
  ['WorkSubmitted', 'Pristatyta'],
  ['JobCompleted', 'Patvirtinta'],
  ['Withdrawal', 'Atsiimta'],
];
const ENDINGS = {
  JobCancelled: 'Atšaukta',
  ClientRefunded: 'Grąžinta užsakovui',
  DisputeOpened: 'Ginčas',
  DisputeResolved: 'Ginčas išspręstas',
  DisputeExpired: 'Ginčas pasibaigė',
};
const METHODS = {
  JobCreated: 'createJob',
  JobAccepted: 'acceptJob',
  WorkSubmitted: 'submitWork',
  JobCompleted: 'approveWork',
  JobCancelled: 'cancelJob',
  ClientRefunded: 'refundClient',
  DisputeOpened: 'openDispute',
  DisputeResolved: 'resolveDispute',
  DisputeExpired: 'expireDispute',
  Withdrawal: 'withdraw',
};
const THEMES = {
  light: { bg: '#f9fbfa', tile: '#edf1ef', ink: '#1b2723', muted: '#55635e', line: '#c3cec9',
    accent: '#1f7560', onAccent: '#ffffff', status: '#9c4f1a', statusSoft: '#f5e6da' },
  dark: { bg: '#1a2023', tile: '#212a2d', ink: '#dde5e2', muted: '#93a19c', line: '#364247',
    accent: '#6cc3a5', onAccent: '#0e2720', status: '#e59a6b', statusSoft: '#3a281d' },
};
const WIDTH = 860;

const esc = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const short = (hex) => `${hex.slice(0, 6)}…${hex.slice(-4)}`;
const eth = (wei) => Number(formatEther(wei)).toFixed(6).replace(/\.?0+$/, '');
const utc = (seconds) => new Date(Number(seconds) * 1000).toISOString().slice(0, 16).replace('T', ' ');
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

export async function collect(provider, deployment) {
  const contract = new Contract(deployment.address, deployment.abi, provider);
  const latest = await provider.getBlockNumber();
  const logs = [];
  for (let from = deployment.blockNumber; from <= latest; from += 50000)
    logs.push(...(await contract.queryFilter('*', from, Math.min(from + 49999, latest))));

  const txs = [];
  for (const hash of [...new Set(logs.map((log) => log.transactionHash))]) {
    const [tx, receipt] = await Promise.all([provider.getTransaction(hash), provider.getTransactionReceipt(hash)]);
    const block = await provider.getBlock(receipt.blockNumber);
    const events = logs
      .filter((log) => log.transactionHash === hash && log.fragment)
      .map((log) => ({ name: log.fragment.name, jobId: log.args.jobId ?? null }));
    const direct = tx.to !== null && same(tx.to, deployment.address);
    txs.push({
      hash,
      direct,
      block: receipt.blockNumber,
      time: block.timestamp,
      from: tx.from,
      method: (direct && contract.interface.parseTransaction(tx)?.name) || METHODS[events[0]?.name] || '?',
      gasUsed: receipt.gasUsed,
      fee: receipt.fee,
      events,
    });
  }
  const count = await contract.jobCount();
  const jobs = count ? await contract.getJobs(0n, count < 50n ? count : 50n) : [];
  return {
    address: deployment.address,
    latest,
    txs: txs.sort((a, b) => a.block - b.block),
    jobs: jobs.map((job, id) => ({
      id,
      title: job.title,
      amount: job.amount,
      client: job.client,
      freelancer: job.freelancer,
    })),
  };
}

function lifecycle(job, txs) {
  const own = txs.filter((tx) => tx.events.some((e) => e.jobId !== null && Number(e.jobId) === job.id));
  const find = (name) => own.find((tx) => tx.events.some((e) => e.name === name));
  const steps = STEPS.map(([event, label]) => ({ label, tx: event === 'Withdrawal' ? null : find(event) }));
  const paid = steps[3].tx;
  if (paid)
    steps[4].tx = txs.find((tx) => tx.method === 'withdraw' && same(tx.from, job.freelancer) && tx.block >= paid.block);
  const endTx = [...own].reverse().find((tx) => tx.events.some((e) => ENDINGS[e.name]));
  const ending = endTx && ENDINGS[endTx.events.find((e) => ENDINGS[e.name]).name];
  return { steps, ending, endTx };
}

function svgText(x, y, text, color, size = 13, extra = '') {
  return `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" ${extra}>${esc(text)}</text>`;
}

export function dashboardSvg(data, theme) {
  const c = THEMES[theme];
  const parts = [];
  const deposited = data.jobs.reduce((sum, job) => sum + job.amount, 0n);
  const fees = data.txs.reduce((sum, tx) => sum + tx.fee, 0n);
  parts.push(svgText(24, 38, 'TrustEscrow Sepolia transakcijos', c.ink, 20, 'font-weight="700"'));
  parts.push(svgText(24, 60, `Escrow ${short(data.address)} · iki bloko ${data.latest} · ${utc(data.updated)} UTC`, c.muted, 13));

  const tiles = [
    ['Sutartys', String(data.jobs.length)],
    ['Transakcijos', String(data.txs.length)],
    ['Įnešta', `${eth(deposited)} ETH`],
    ['Mokesčiai', `${eth(fees)} ETH`],
  ];
  const tileWidth = (WIDTH - 48 - 3 * 12) / 4;
  tiles.forEach(([label, value], i) => {
    const x = 24 + i * (tileWidth + 12);
    parts.push(`<rect x="${x}" y="80" width="${tileWidth}" height="70" rx="14" fill="${c.tile}"/>`);
    parts.push(svgText(x + 16, 106, label, c.muted, 13));
    parts.push(svgText(x + 16, 134, value, c.ink, 21, 'font-weight="600"'));
  });

  let y = 190;
  parts.push(svgText(24, y, 'Sutarčių eiga', c.ink, 15, 'font-weight="700"'));
  y += 20;
  const trackX = 250;
  const gap = (WIDTH - trackX - 230) / (STEPS.length - 1);
  for (const job of data.jobs) {
    const { steps, ending, endTx } = lifecycle(job, data.txs);
    const title = job.title.length > 26 ? `${job.title.slice(0, 25)}…` : job.title;
    parts.push(svgText(24, y + 24, `#${job.id} ${title}`, c.ink, 14, 'font-weight="600"'));
    parts.push(svgText(24, y + 44, `${eth(job.amount)} ETH`, c.muted, 13));
    steps.forEach((step, i) => {
      const x = trackX + i * gap;
      if (i > 0) {
        const done = step.tx && steps[i - 1].tx;
        parts.push(`<line x1="${x - gap + 12}" y1="${y + 20}" x2="${x - 12}" y2="${y + 20}" stroke="${done ? c.accent : c.line}" stroke-width="2" stroke-linecap="round"/>`);
      }
      if (step.tx) {
        parts.push(`<circle cx="${x}" cy="${y + 20}" r="10" fill="${c.accent}"/>`);
        parts.push(`<path d="M${x - 4.5} ${y + 20}l3 3 6-6.5" fill="none" stroke="${c.onAccent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
      } else {
        parts.push(`<circle cx="${x}" cy="${y + 20}" r="8" fill="${c.bg}" stroke="${c.line}" stroke-width="2"/>`);
      }
      parts.push(svgText(x, y + 48, step.label, step.tx ? c.ink : c.muted, 12, 'text-anchor="middle"'));
      if (step.tx) parts.push(svgText(x, y + 64, `#${step.tx.block}`, c.muted, 11, 'text-anchor="middle"'));
    });
    if (ending) {
      const x = WIDTH - 24 - 170;
      parts.push(`<rect x="${x}" y="${y + 6}" width="170" height="28" rx="14" fill="${c.statusSoft}"/>`);
      parts.push(`<path d="M${x + 18} ${y + 12}l-7 13h14z" fill="none" stroke="${c.status}" stroke-width="1.8" stroke-linejoin="round"/>`);
      parts.push(svgText(x + 31, y + 25, ending, c.ink, 12, 'font-weight="600"'));
      parts.push(svgText(x + 85, y + 50, `#${endTx.block}`, c.muted, 11, 'text-anchor="middle"'));
    }
    y += 84;
  }
  if (!data.jobs.length) {
    parts.push(svgText(24, y + 20, 'Sutarčių dar nėra.', c.muted, 13));
    y += 40;
  }

  y += 16;
  parts.push(svgText(24, y, 'Mokestis už transakciją (gasUsed × kaina)', c.ink, 15, 'font-weight="700"'));
  y += 16;
  const most = data.txs.reduce((max, tx) => (tx.fee > max ? tx.fee : max), 1n);
  const barX = 250;
  const barMax = WIDTH - barX - 130;
  for (const tx of data.txs) {
    const job = tx.events.find((e) => e.jobId !== null);
    const label = `${tx.method}${job ? ` #${job.jobId}` : ''}`;
    const width = Math.max(4, Number((tx.fee * 1000n) / most) / 1000 * barMax);
    parts.push(svgText(24, y + 15, label, c.ink, 13));
    parts.push(`<rect x="${barX}" y="${y + 4}" width="${width}" height="14" rx="4" fill="${c.accent}"/>`);
    parts.push(svgText(barX + width + 8, y + 15, `${eth(tx.fee)} ETH`, c.muted, 12));
    y += 26;
  }
  y += 16;
  parts.push(svgText(24, y, 'Šaltinis: Sepolia kvitai ir TrustEscrow įvykiai. Atsiimta – vykdytojo withdraw po patvirtinimo.', c.muted, 11));

  const height = y + 20;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" font-family="'DM Sans', 'Segoe UI', Helvetica, Arial, sans-serif" role="img" aria-label="TrustEscrow Sepolia transakcijų suvestinė">
<rect width="${WIDTH}" height="${height}" rx="20" fill="${c.bg}"/>
${parts.join('\n')}
</svg>
`;
}

export function dashboardMarkdown(data) {
  const happy = data.jobs.some((job) => lifecycle(job, data.txs).steps.every((step) => step.tx));
  const rows = data.txs.map((tx) => {
    const job = tx.events.find((e) => e.jobId !== null);
    const events = tx.events.map((e) => `\`${e.name}\``).join(', ');
    return `| ${utc(tx.time)} | \`${tx.method}\`${tx.direct ? '' : ' ¹'} | ${job ? `#${job.jobId}` : '–'} | \`${short(tx.from)}\` | ${tx.block} | ${tx.gasUsed} | ${eth(tx.fee)} | ${events} | [${short(tx.hash)}](${EXPLORER}/tx/${tx.hash}) |`;
  });
  return [
    START,
    '<picture>',
    '  <source media="(prefers-color-scheme: dark)" srcset="docs/sepolia-dashboard-dark.svg">',
    '  <img alt="TrustEscrow Sepolia transakcijų suvestinė" src="docs/sepolia-dashboard-light.svg">',
    '</picture>',
    '',
    `Pilnas scenarijus (sukurti → priimti → pristatyti → patvirtinti → atsiimti): **${happy ? 'atliktas' : 'dar neatliktas'}**.`,
    '',
    '| Laikas (UTC) | Funkcija | Sutartis | Siuntėjas | Blokas | Gas | Mokestis, ETH | Įvykiai | Transakcija |',
    '|---|---|---|---|---:|---:|---:|---|---|',
    ...(rows.length ? rows : ['| – | – | – | – | – | – | – | – | – |']),
    ...(data.txs.some((tx) => !tx.direct)
      ? ['', '¹ Siųsta per MetaMask išmaniąją paskyrą (EIP-7702): išorinės transakcijos gavėjas – kita sutartis, funkcija nustatyta pagal TrustEscrow įvykį.']
      : []),
    END,
  ].join('\n');
}

export function replaceSection(readme, section) {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start < 0 || end < start) throw new Error(`README.md has no ${START} … ${END} section.`);
  return readme.slice(0, start) + section + readme.slice(end + END.length);
}

async function main() {
  const deployment = JSON.parse(await readFile(DEPLOYMENT, 'utf8'));
  const provider = new JsonRpcProvider(RPC, 11155111, { staticNetwork: true });
  const data = { ...(await collect(provider, deployment)), updated: Math.floor(Date.now() / 1000) };
  for (const theme of Object.keys(THEMES))
    await writeFile(path.join(ROOT, 'docs', `sepolia-dashboard-${theme}.svg`), dashboardSvg(data, theme));
  await writeFile(README, replaceSection(await readFile(README, 'utf8'), dashboardMarkdown(data)));
  console.log(`${data.jobs.length} contracts, ${data.txs.length} transactions: README.md and docs/sepolia-dashboard-*.svg updated.`);
}

if (process.argv[1] === import.meta.filename) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
