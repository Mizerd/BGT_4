const fs = require("node:fs");
const path = require("node:path");
const { artifacts } = require("hardhat");

async function exportAbi() {
  const { abi } = await artifacts.readArtifact("TrustEscrow");
  const directory = path.join(__dirname, "..", "integration");
  fs.mkdirSync(directory, { recursive: true });
  const filename = path.join(directory, "TrustEscrow.abi.json");
  fs.writeFileSync(filename, `${JSON.stringify(abi, null, 2)}\n`);
  console.log("ABI exported to integration/TrustEscrow.abi.json.");
  return abi;
}

if (require.main === module) {
  exportAbi().catch((error) => {
    console.error(error.shortMessage || error.message);
    process.exitCode = 1;
  });
}

module.exports = { exportAbi };
