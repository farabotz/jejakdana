const { execSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const BACKUP = path.join(os.tmpdir(), "jejakdana-e2e-config-backup.js");

function portOpen(port) {
  return new Promise((resolve) => {
    const s = net.connect(port, "127.0.0.1");
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => resolve(false));
  });
}

module.exports = async () => {
  for (let i = 0; i < 60 && !(await portOpen(8545)); i++) await new Promise((r) => setTimeout(r, 1000));

  const configFile = path.join(ROOT, "frontend", "config.js");
  if (fs.existsSync(configFile) && !fs.readFileSync(configFile, "utf8").includes('"chainId": 31337')) {
    fs.copyFileSync(configFile, BACKUP); // simpan config Sepolia agar tidak tertimpa permanen
  }
  const run = (cmd) => execSync(cmd, { cwd: ROOT, stdio: "pipe", shell: true }).toString();
  run("npx hardhat run scripts/deploy.js --network localhost");
  run("npx hardhat run scripts/seed.js --network localhost");
};
