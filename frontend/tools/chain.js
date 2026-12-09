const UNITS = { s: 1, m: 60, h: 3600, d: 86400 };

export function seconds(text) {
  const match = /^(\d+)([smhd]?)$/.exec(text ?? '');
  if (!match) throw new Error('Use a duration like 90, 30m, 12h or 8d.');
  return Number(match[1]) * UNITS[match[2] || 's'];
}

export function checkUrl(url) {
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(url))
    throw new Error(`${url} is not a local node.`);
}

async function rpc(url, method, params = []) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const body = await response.json();
  if (body.error) throw new Error(body.error.message);
  return body.result;
}

async function main([command, value]) {
  const url = process.env.RPC_URL ?? 'http://127.0.0.1:8545';
  checkUrl(url);
  if ((await rpc(url, 'eth_chainId')) !== '0x7a69')
    throw new Error('The node is not Hardhat Local (chain 31337).');
  if (command === 'advance') {
    await rpc(url, 'evm_increaseTime', [seconds(value)]);
    await rpc(url, 'evm_mine');
  } else if (command !== 'time') {
    throw new Error('Usage: npm run chain -- time | advance <90 | 30m | 12h | 8d>');
  }
  const block = await rpc(url, 'eth_getBlockByNumber', ['latest', false]);
  console.log(
    `Block ${Number(block.number)}, chain time ${new Date(Number(block.timestamp) * 1000).toISOString()}`,
  );
}

if (process.argv[1] === import.meta.filename) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
