require("dotenv").config();
const path = require("node:path");
const { ethers } = require("ethers");

const VIESAS_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const NARSYKLE = "https://sepolia.etherscan.io";
const FUNKCIJOS = {
  JobCreated: "createJob",
  JobAccepted: "acceptJob",
  WorkSubmitted: "submitWork",
  JobCompleted: "approveWork",
  JobCancelled: "cancelJob",
  ClientRefunded: "refundClient",
  DisputeOpened: "openDispute",
  DisputeResolved: "resolveDispute",
  DisputeExpired: "expireDispute",
  Withdrawal: "withdraw"
};

function sutrumpinti(reiksme) {
  return `${reiksme.slice(0, 10)}…${reiksme.slice(-8)}`;
}

async function aprasytiTransakcija(teikejas, txHash, diegimas) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) throw new Error(`Not a transaction hash: ${txHash}`);
  const transakcija = await teikejas.getTransaction(txHash);
  const kvitas = await teikejas.getTransactionReceipt(txHash);
  if (transakcija === null || kvitas === null) throw new Error(`Transaction ${txHash} is not mined on this network.`);
  if (kvitas.status !== 1) throw new Error(`Transaction ${txHash} failed.`);

  const sasaja = new ethers.Interface(diegimas.abi);
  const ivykiai = [];
  for (const irasas of kvitas.logs) {
    if (ethers.getAddress(irasas.address) !== ethers.getAddress(diegimas.address)) continue;
    const ivykis = sasaja.parseLog(irasas);
    if (ivykis === null) continue;
    const turiDarba = ivykis.fragment.inputs.some((laukas) => laukas.name === "jobId");
    ivykiai.push(turiDarba ? `${ivykis.name} #${ivykis.args.jobId}` : ivykis.name);
  }

  // MetaMask išmanioji paskyra (EIP-7702) kviečia sutartį per kitą adresą, todėl tikrinami įvykiai.
  const tiesiogiai = transakcija.to !== null && ethers.getAddress(transakcija.to) === ethers.getAddress(diegimas.address);
  if (!tiesiogiai && ivykiai.length === 0) {
    throw new Error(`Transaction ${txHash} was not sent to ${diegimas.address} and has no TrustEscrow events.`);
  }
  const funkcija = tiesiogiai
    ? sasaja.parseTransaction(transakcija).name
    : `${FUNKCIJOS[ivykiai[0].split(" ")[0]]} (EIP-7702)`;

  return {
    hash: kvitas.hash,
    funkcija,
    siuntejas: transakcija.from,
    blokas: kvitas.blockNumber,
    ivykiai
  };
}

function sudarytiLentele(eilutes) {
  const lentele = [
    "| Žingsnis | Funkcija | Siuntėjas | Blokas | Įvykiai | Etherscan |",
    "|---:|---|---|---:|---|---|"
  ];
  eilutes.forEach((eilute, numeris) => {
    const siuntejas = `[\`${sutrumpinti(eilute.siuntejas)}\`](${NARSYKLE}/address/${eilute.siuntejas})`;
    const nuoroda = `[\`${sutrumpinti(eilute.hash)}\`](${NARSYKLE}/tx/${eilute.hash})`;
    const ivykiai = eilute.ivykiai.map((ivykis) => `\`${ivykis}\``).join(", ");
    lentele.push(`| ${numeris + 1} | \`${eilute.funkcija}\` | ${siuntejas} | ${eilute.blokas} | ${ivykiai} | ${nuoroda} |`);
  });
  return lentele.join("\n");
}

async function main() {
  const hashai = process.argv.slice(2);
  if (hashai.length === 0) throw new Error("Usage: npm run evidence:sepolia -- <tx hash> [<tx hash> ...]");

  const diegimas = require(path.join(__dirname, "..", "deployments", "11155111.json"));
  const teikejas = new ethers.JsonRpcProvider(process.env.SEPOLIA_RPC_URL || VIESAS_RPC);
  const { chainId } = await teikejas.getNetwork();
  if (chainId !== 11155111n) throw new Error(`Expected Sepolia (11155111), got chain ${chainId}.`);

  const eilutes = [];
  for (const txHash of hashai) {
    eilutes.push(await aprasytiTransakcija(teikejas, txHash, diegimas));
  }
  console.log(sudarytiLentele(eilutes));
}

if (require.main === module) {
  main().catch((klaida) => {
    console.error(klaida.shortMessage || klaida.message);
    process.exitCode = 1;
  });
}

module.exports = { aprasytiTransakcija, sudarytiLentele };
