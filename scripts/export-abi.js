const fs = require("node:fs");
const path = require("node:path");
const { artifacts } = require("hardhat");

async function eksportuotiAbi() {
  const { abi } = await artifacts.readArtifact("TrustEscrow");
  const katalogas = path.join(__dirname, "..", "integration");
  fs.mkdirSync(katalogas, { recursive: true });
  const failoKelias = path.join(katalogas, "TrustEscrow.abi.json");
  fs.writeFileSync(failoKelias, `${JSON.stringify(abi, null, 2)}\n`);
  console.log("ABI exported to integration/TrustEscrow.abi.json.");
  return abi;
}

if (require.main === module) {
  eksportuotiAbi().catch((klaida) => {
    console.error(klaida.shortMessage || klaida.message);
    process.exitCode = 1;
  });
}

module.exports = { eksportuotiAbi };
