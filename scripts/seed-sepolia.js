// Seed kecil untuk Sepolia: hanya membuat 3 kampanye karhutla (opsional).
// Penerima didaftarkan lewat Panel Admin dengan alamat wallet asli mereka.
// SEPOLIA_MANAGER (opsional, di .env) = alamat pengelola; default = deployer.
const fs = require("node:fs");
const path = require("node:path");
const hre = require("hardhat");
const { ROOT, assertAllowedNetwork, readDeployment } = require("./lib");
const data = require("./seed-data");

async function main() {
  const { ethers } = hre;
  const net = await assertAllowedNetwork(ethers);
  if (net.chainId !== 11155111) throw new Error("seed-sepolia.js hanya untuk Sepolia.");
  const d = readDeployment("sepolia");
  const [admin] = await ethers.getSigners();
  const jd = await ethers.getContractAt("JejakDana", d.address, admin);
  if ((await jd.campaignCount()) > 0n) throw new Error("Contract Sepolia sudah punya kampanye. Seed dibatalkan.");

  const manager = process.env.SEPOLIA_MANAGER || admin.address;
  if (!ethers.isAddress(manager)) throw new Error("SEPOLIA_MANAGER bukan alamat yang valid.");

  for (const c of data.campaigns) {
    const hash = ethers.keccak256(fs.readFileSync(path.join(ROOT, "frontend", c.metadataFile)));
    const tx = await jd.createCampaign(c.title, c.region, c.metadataFile, hash, manager);
    await tx.wait();
    console.log(`+ ${c.title} — ${d.explorerUrl}/tx/${tx.hash}`);
  }
  console.log(`Pengelola ketiga kampanye: ${manager}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exitCode = 1;
});
