// Utilitas bersama untuk skrip deploy/seed/verify.
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const ALLOWED_CHAINS = {
  31337: {
    name: "localhost",
    label: "Hardhat Lokal",
    rpcUrl: "http://127.0.0.1:8545",
    explorerUrl: "",
  },
  11155111: {
    name: "sepolia",
    label: "Ethereum Sepolia",
    rpcUrl: process.env.PUBLIC_SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com",
    explorerUrl: "https://sepolia.etherscan.io",
  },
};

/** Menolak jaringan selain Hardhat lokal (31337) dan Sepolia (11155111). Mainnet DILARANG. */
async function assertAllowedNetwork(ethers) {
  const { chainId } = await ethers.provider.getNetwork();
  const info = ALLOWED_CHAINS[Number(chainId)];
  if (!info) {
    throw new Error(
      `DITOLAK: chainId ${chainId} tidak diizinkan. JejakDana hanya boleh berjalan di Hardhat lokal (31337) atau Sepolia (11155111). Mainnet dilarang.`
    );
  }
  return { chainId: Number(chainId), ...info };
}

function deploymentPath(networkName) {
  return path.join(ROOT, "deployments", `${networkName}.json`);
}

function readDeployment(networkName) {
  const file = deploymentPath(networkName);
  if (!fs.existsSync(file)) {
    throw new Error(`Belum ada deployment untuk "${networkName}" (${path.relative(ROOT, file)}). Jalankan deploy dulu.`);
  }
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/** Menulis frontend/config.js dari data deployment. Hanya data publik: tidak ada key/secret. */
function writeFrontendConfig(deployment) {
  const config = {
    appName: "JejakDana",
    network: deployment.network,
    networkLabel: deployment.networkLabel,
    chainId: deployment.chainId,
    address: deployment.address,
    deployBlock: deployment.deployBlock,
    deployTx: deployment.deployTx,
    rpcUrl: deployment.rpcUrl,
    explorerUrl: deployment.explorerUrl,
    deployedAt: deployment.deployedAt,
    abi: deployment.abi,
  };
  const content =
    "// DIHASILKAN OTOMATIS oleh scripts/deploy.js, jangan diedit manual.\n" +
    "// Berisi data publik saja (alamat contract, ABI, RPC publik). Tidak ada private key.\n" +
    `export const CONFIG = ${JSON.stringify(config, null, 2)};\n`;
  const file = path.join(ROOT, "frontend", "config.js");
  fs.writeFileSync(file, content);
  return file;
}

module.exports = { ROOT, ALLOWED_CHAINS, assertAllowedNetwork, deploymentPath, readDeployment, writeFrontendConfig };
