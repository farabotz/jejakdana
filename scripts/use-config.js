// Menulis ulang frontend/config.js dari deployment yang sudah ada.
// Contoh: node scripts/use-config.js sepolia   |   node scripts/use-config.js localhost
const { readDeployment, writeFrontendConfig } = require("./lib");

const network = process.argv[2];
if (!["localhost", "sepolia"].includes(network)) {
  console.error("Pakai: node scripts/use-config.js <localhost|sepolia>");
  process.exit(1);
}
try {
  const d = readDeployment(network);
  writeFrontendConfig(d);
  console.log(`frontend/config.js sekarang memakai ${d.networkLabel} — ${d.address}`);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
