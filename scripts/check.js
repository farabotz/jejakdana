// Memeriksa bahwa data on-chain lokal sama dengan data seed yang diharapkan.
const hre = require("hardhat");
const { assertAllowedNetwork, readDeployment } = require("./lib");
const { expectedSummary } = require("./seed-data");

async function main() {
  const { ethers } = hre;
  const net = await assertAllowedNetwork(ethers);
  const d = readDeployment(net.name);
  const jd = await ethers.getContractAt("JejakDana", d.address);
  const exp = expectedSummary(ethers.parseEther);

  let failures = 0;
  const check = (label, actual, expected) => {
    const ok = actual === expected;
    if (!ok) failures++;
    console.log(`${ok ? "OK  " : "GAGAL"} ${label}: ${actual}${ok ? "" : ` (harusnya ${expected})`}`);
  };

  check("campaignCount", await jd.campaignCount(), BigInt(exp.campaignCount));
  check("jumlah penerima", BigInt((await jd.getRecipientList()).length), BigInt(exp.recipientCount));
  check("disbursementCount", await jd.disbursementCount(), BigInt(exp.disbursementCount));

  let sumAvailable = 0n;
  for (let i = 0; i < exp.perCampaign.length; i++) {
    const e = exp.perCampaign[i];
    const c = await jd.getCampaign(i);
    const available = await jd.availableBalance(i);
    sumAvailable += available;
    check(`#${i} ${e.title} availableBalance (ETH)`, ethers.formatEther(available), ethers.formatEther(e.available));
    check(`#${i} totalDonated (ETH)`, ethers.formatEther(c.totalDonated), ethers.formatEther(e.donated));
    check(`#${i} donorCount`, c.donorCount, BigInt(e.donorCount));
    check(`#${i} open`, c.open, e.open);
  }
  const balance = await ethers.provider.getBalance(d.address);
  check("invariant saldo == Σ availableBalance (ETH)", ethers.formatEther(balance), ethers.formatEther(sumAvailable));

  if (failures) {
    console.error(`\n${failures} pemeriksaan gagal.`);
    process.exitCode = 1;
  } else {
    console.log("\nSemua pemeriksaan lulus.");
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exitCode = 1;
});
