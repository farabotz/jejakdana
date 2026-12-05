// Mengisi data demo ke Hardhat lokal: 3 kampanye karhutla, 5 penerima, donasi, penyaluran, konfirmasi.
// Jalankan setelah npm run deploy:local.
const fs = require("node:fs");
const path = require("node:path");
const hre = require("hardhat");
const { ROOT, assertAllowedNetwork, readDeployment } = require("./lib");
const data = require("./seed-data");

const fileHash = (relPath) => hre.ethers.keccak256(fs.readFileSync(path.join(ROOT, "frontend", relPath)));

async function advance(days) {
  if (!days) return;
  await hre.network.provider.send("evm_increaseTime", [Math.round(days * 86400)]);
}

async function main() {
  const { ethers } = hre;
  const net = await assertAllowedNetwork(ethers);
  if (net.chainId !== 31337) throw new Error("seed.js hanya untuk Hardhat lokal. Untuk Sepolia pakai npm run seed:sepolia.");

  const d = readDeployment("localhost");
  if ((await ethers.provider.getCode(d.address)) === "0x") {
    throw new Error(`Tidak ada contract di ${d.address}. Node lokal mungkin di-restart — jalankan npm run deploy:local lagi.`);
  }
  const signers = await ethers.getSigners();
  const jd = await ethers.getContractAt("JejakDana", d.address, signers[data.accounts.admin]);
  if ((await jd.campaignCount()) > 0n) {
    throw new Error("Contract sudah berisi data. Restart npm run node lalu deploy ulang untuk seed bersih.");
  }

  const signerOf = (key) => signers[data.accounts[key]];
  const recipientAddr = Object.fromEntries(data.recipients.map((r) => [r.key, signerOf(r.key).address]));

  console.log("Membuat kampanye...");
  for (const c of data.campaigns) {
    await (await jd.createCampaign(c.title, c.region, c.metadataFile, fileHash(c.metadataFile), signerOf(c.manager).address)).wait();
    console.log(`  + ${c.title}`);
  }

  console.log("Mendaftarkan penerima terverifikasi...");
  for (const r of data.recipients) {
    await (await jd.registerRecipient(recipientAddr[r.key], r.name, r.role, r.region)).wait();
    console.log(`  + ${r.name}`);
  }

  console.log("Menjalankan donasi, penyaluran, dan konfirmasi...");
  for (const s of data.steps) {
    await advance(s.days);
    if (s.type === "donate") {
      const donor = signers[data.accounts.donors[s.donor]];
      await (await jd.connect(donor).donate(s.campaign, s.message, { value: ethers.parseEther(s.eth) })).wait();
      console.log(`  donasi   ${s.eth} ETH -> kampanye #${s.campaign}`);
    } else if (s.type === "disburse") {
      const manager = signerOf(data.campaigns[s.campaign].manager);
      await (
        await jd
          .connect(manager)
          .disburse(s.campaign, recipientAddr[s.recipient], ethers.parseEther(s.eth), s.purpose, s.proofFile, fileHash(s.proofFile))
      ).wait();
      console.log(`  salurkan ${s.eth} ETH -> ${s.recipient}`);
    } else if (s.type === "confirm") {
      const disb = await jd.getDisbursement(s.disbursement);
      const recipient = signers.find((x) => x.address === disb.recipient);
      await (await jd.connect(recipient).confirmReceipt(s.disbursement, s.note)).wait();
      console.log(`  konfirmasi penyaluran #${s.disbursement}`);
    } else if (s.type === "close") {
      await (await jd.setCampaignOpen(s.campaign, false)).wait();
      console.log(`  tutup kampanye #${s.campaign}`);
    }
  }

  console.log("\nSeed selesai. Akun demo (impor ke MetaMask, lihat docs/PANDUAN_DEMO.md):");
  const rows = [
    ["Admin", data.accounts.admin],
    ["Pengelola Riau", data.accounts.managerRiau],
    ["Pengelola Kalteng & Sumsel", data.accounts.managerKalteng],
    ...data.recipients.map((r) => [r.name, data.accounts[r.key]]),
  ];
  for (const [label, i] of rows) console.log(`  ${label.padEnd(38)} akun #${String(i).padEnd(3)} ${signers[i].address}`);
  console.log(`  ${"Donatur".padEnd(38)} akun #${data.accounts.donors.join(", #")}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exitCode = 1;
});
