// Verifikasi source code JejakDana di Etherscan Sepolia (transparansi: publik bisa membaca kodenya).
const hre = require("hardhat");
const { assertAllowedNetwork, readDeployment } = require("./lib");

async function main() {
  const net = await assertAllowedNetwork(hre.ethers);
  if (net.chainId !== 11155111) throw new Error("Verifikasi Etherscan hanya untuk Sepolia.");
  if (!process.env.ETHERSCAN_API_KEY) throw new Error("ETHERSCAN_API_KEY kosong di .env.");

  const d = readDeployment("sepolia");
  console.log(`Memverifikasi ${d.address} ...`);
  try {
    await hre.run("verify:verify", { address: d.address, constructorArguments: [] });
  } catch (err) {
    if (/already verified/i.test(err.message)) console.log("Contract sudah terverifikasi sebelumnya.");
    else throw err;
  }
  console.log(`Source code: ${d.explorerUrl}/address/${d.address}#code`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exitCode = 1;
});
