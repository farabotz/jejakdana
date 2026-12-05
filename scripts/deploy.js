// Deploy JejakDana lalu tulis deployments/<network>.json dan frontend/config.js.
// Jalankan: npm run deploy:local  |  npm run deploy:sepolia
const fs = require("node:fs");
const path = require("node:path");
const hre = require("hardhat");
const { ROOT, assertAllowedNetwork, deploymentPath, writeFrontendConfig } = require("./lib");

async function main() {
  const { ethers } = hre;
  const net = await assertAllowedNetwork(ethers);

  if (net.chainId === 11155111 && !process.env.PRIVATE_KEY) {
    throw new Error("PRIVATE_KEY kosong. Isi .env dengan private key wallet KHUSUS testnet yang berisi Sepolia ETH (lihat .env.example).");
  }

  const [deployer] = await ethers.getSigners();
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`Jaringan : ${net.label} (chainId ${net.chainId})`);
  console.log(`Deployer : ${deployer.address}`);
  console.log(`Saldo    : ${ethers.formatEther(balance)} ETH`);
  if (balance === 0n) throw new Error("Saldo deployer 0. Minta Sepolia ETH dari faucet terlebih dulu.");

  const factory = await ethers.getContractFactory("JejakDana");
  const contract = await factory.deploy();
  const deployTx = contract.deploymentTransaction();
  console.log(`Tx deploy: ${deployTx.hash} — menunggu konfirmasi...`);
  const receipt = await deployTx.wait(net.chainId === 31337 ? 1 : 2);
  const address = await contract.getAddress();

  const deployment = {
    network: net.name,
    networkLabel: net.label,
    chainId: net.chainId,
    address,
    deployer: deployer.address,
    deployBlock: receipt.blockNumber,
    deployTx: deployTx.hash,
    rpcUrl: net.rpcUrl,
    explorerUrl: net.explorerUrl,
    deployedAt: new Date().toISOString(),
    abi: JSON.parse(contract.interface.formatJson()),
  };

  fs.mkdirSync(path.join(ROOT, "deployments"), { recursive: true });
  fs.writeFileSync(deploymentPath(net.name), JSON.stringify(deployment, null, 2) + "\n");
  const configFile = writeFrontendConfig(deployment);

  console.log(`\nJejakDana ter-deploy di ${address} (blok ${receipt.blockNumber})`);
  console.log(`Config frontend: ${path.relative(ROOT, configFile)}`);
  if (net.explorerUrl) {
    console.log(`Etherscan: ${net.explorerUrl}/address/${address}`);
    console.log("Langkah berikut: npm run verify:sepolia (verifikasi source code agar publik bisa membaca kodenya).");
  } else {
    console.log("Langkah berikut: npm run seed:local");
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exitCode = 1;
});
