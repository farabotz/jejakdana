const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");

const ETH = (v) => ethers.parseEther(String(v));
const PROOF = ethers.keccak256(ethers.toUtf8Bytes("nota-pembelian-masker.pdf"));
const Role = { Posko: 0, Relawan: 1, Vendor: 2, Penyintas: 3, Lembaga: 4 };

async function deployFixture() {
  const [admin, manager, manager2, posko, vendor, donor1, donor2, donor3, stranger] = await ethers.getSigners();
  const JejakDana = await ethers.getContractFactory("JejakDana");
  const jd = await JejakDana.deploy();
  await jd.waitForDeployment();
  return { jd, admin, manager, manager2, posko, vendor, donor1, donor2, donor3, stranger };
}

/** Dua kampanye (Riau dikelola manager, Kalteng dikelola manager2) + dua penerima terverifikasi. */
async function seededFixture() {
  const ctx = await deployFixture();
  const { jd, manager, manager2, posko, vendor } = ctx;
  await jd.createCampaign("Karhutla Riau 2026", "Pelalawan, Riau", "https://contoh.id/riau", ethers.ZeroHash, manager.address);
  await jd.createCampaign("Karhutla Kalteng 2026", "Pulang Pisau, Kalimantan Tengah", "", ethers.ZeroHash, manager2.address);
  await jd.registerRecipient(posko.address, "Posko Desa Kuala Panduk", Role.Posko, "Pelalawan, Riau");
  await jd.registerRecipient(vendor.address, "CV Masker Sehat", Role.Vendor, "Pekanbaru, Riau");
  return ctx;
}

async function fundedFixture() {
  const ctx = await seededFixture();
  const { jd, donor1, donor2 } = ctx;
  await jd.connect(donor1).donate(0, "Semoga cepat pulih", { value: ETH(3) });
  await jd.connect(donor2).donate(0, "", { value: ETH(2) });
  await jd.connect(donor2).donate(1, "Untuk Kalteng", { value: ETH(1) });
  return ctx;
}

async function sumAvailable(jd) {
  const n = await jd.campaignCount();
  let total = 0n;
  for (let i = 0n; i < n; i++) total += await jd.availableBalance(i);
  return total;
}

describe("JejakDana", function () {
  describe("Deploy", function () {
    it("deployer menjadi admin (owner) dan belum ada kampanye", async function () {
      const { jd, admin } = await loadFixture(deployFixture);
      expect(await jd.owner()).to.equal(admin.address);
      expect(await jd.campaignCount()).to.equal(0n);
      expect(await jd.disbursementCount()).to.equal(0n);
      expect(await jd.MAX_MESSAGE_BYTES()).to.equal(140n);
    });

    it("tidak bisa melepas kepemilikan (renounceOwnership dimatikan)", async function () {
      const { jd, stranger } = await loadFixture(deployFixture);
      await expect(jd.renounceOwnership()).to.be.revertedWithCustomError(jd, "RenounceDisabled");
      await expect(jd.connect(stranger).renounceOwnership())
        .to.be.revertedWithCustomError(jd, "OwnableUnauthorizedAccount")
        .withArgs(stranger.address);
    });
  });

  describe("Admin: kampanye", function () {
    it("membuat kampanye dan memancarkan CampaignCreated", async function () {
      const { jd, manager } = await loadFixture(deployFixture);
      const metaHash = ethers.keccak256(ethers.toUtf8Bytes("metadata"));
      await expect(jd.createCampaign("Karhutla Riau 2026", "Pelalawan, Riau", "ipfs://meta", metaHash, manager.address))
        .to.emit(jd, "CampaignCreated")
        .withArgs(0n, "Karhutla Riau 2026", "Pelalawan, Riau", manager.address);

      const c = await jd.getCampaign(0);
      expect(c.title).to.equal("Karhutla Riau 2026");
      expect(c.region).to.equal("Pelalawan, Riau");
      expect(c.metadataURI).to.equal("ipfs://meta");
      expect(c.metadataHash).to.equal(metaHash);
      expect(c.manager).to.equal(manager.address);
      expect(c.open).to.equal(true);
      expect(c.totalDonated).to.equal(0n);
      expect(c.createdAt).to.be.greaterThan(0n);
      expect(await jd.campaignCount()).to.equal(1n);
      expect((await jd.getAllCampaigns()).length).to.equal(1);
    });

    it("menolak judul atau wilayah kosong dan manager alamat nol", async function () {
      const { jd, manager } = await loadFixture(deployFixture);
      await expect(jd.createCampaign("", "Riau", "", ethers.ZeroHash, manager.address))
        .to.be.revertedWithCustomError(jd, "EmptyField")
        .withArgs("title");
      await expect(jd.createCampaign("Judul", "", "", ethers.ZeroHash, manager.address))
        .to.be.revertedWithCustomError(jd, "EmptyField")
        .withArgs("region");
      await expect(jd.createCampaign("Judul", "Riau", "", ethers.ZeroHash, ethers.ZeroAddress)).to.be.revertedWithCustomError(
        jd,
        "ZeroAddress"
      );
    });

    it("menolak non-admin untuk semua fungsi admin", async function () {
      const { jd, stranger, manager, posko } = await loadFixture(seededFixture);
      const s = jd.connect(stranger);
      const err = "OwnableUnauthorizedAccount";
      await expect(s.createCampaign("X", "Y", "", ethers.ZeroHash, manager.address)).to.be.revertedWithCustomError(jd, err);
      await expect(s.setCampaignOpen(0, false)).to.be.revertedWithCustomError(jd, err);
      await expect(s.setCampaignManager(0, stranger.address)).to.be.revertedWithCustomError(jd, err);
      await expect(s.registerRecipient(stranger.address, "Saya", Role.Penyintas, "Riau")).to.be.revertedWithCustomError(jd, err);
      await expect(s.revokeRecipient(posko.address)).to.be.revertedWithCustomError(jd, err);
    });

    it("membuka/menutup kampanye dan memancarkan CampaignStatusChanged", async function () {
      const { jd } = await loadFixture(seededFixture);
      await expect(jd.setCampaignOpen(0, false)).to.emit(jd, "CampaignStatusChanged").withArgs(0n, false);
      expect((await jd.getCampaign(0)).open).to.equal(false);
      await expect(jd.setCampaignOpen(0, true)).to.emit(jd, "CampaignStatusChanged").withArgs(0n, true);
      expect((await jd.getCampaign(0)).open).to.equal(true);
    });

    it("mengganti pengelola dan memancarkan ManagerChanged", async function () {
      const { jd, manager, manager2 } = await loadFixture(seededFixture);
      await expect(jd.setCampaignManager(0, manager2.address))
        .to.emit(jd, "ManagerChanged")
        .withArgs(0n, manager.address, manager2.address);
      expect((await jd.getCampaign(0)).manager).to.equal(manager2.address);
      await expect(jd.setCampaignManager(0, ethers.ZeroAddress)).to.be.revertedWithCustomError(jd, "ZeroAddress");
    });

    it("menolak operasi pada kampanye yang tidak ada", async function () {
      const { jd, manager, posko, donor1 } = await loadFixture(seededFixture);
      await expect(jd.setCampaignOpen(99, false)).to.be.revertedWithCustomError(jd, "CampaignNotFound").withArgs(99n);
      await expect(jd.setCampaignManager(99, manager.address)).to.be.revertedWithCustomError(jd, "CampaignNotFound");
      await expect(jd.getCampaign(99)).to.be.revertedWithCustomError(jd, "CampaignNotFound");
      await expect(jd.availableBalance(99)).to.be.revertedWithCustomError(jd, "CampaignNotFound");
      await expect(jd.donationCount(99)).to.be.revertedWithCustomError(jd, "CampaignNotFound");
      await expect(jd.getDonations(99, 0, 10)).to.be.revertedWithCustomError(jd, "CampaignNotFound");
      await expect(jd.getCampaignDisbursements(99)).to.be.revertedWithCustomError(jd, "CampaignNotFound");
      await expect(jd.getCampaignDisbursementIds(99)).to.be.revertedWithCustomError(jd, "CampaignNotFound");
      await expect(jd.connect(donor1).donate(99, "", { value: ETH(1) })).to.be.revertedWithCustomError(jd, "CampaignNotFound");
      await expect(jd.connect(manager).disburse(99, posko.address, 1n, "x", "y", PROOF)).to.be.revertedWithCustomError(
        jd,
        "CampaignNotFound"
      );
    });
  });

  describe("Admin: penerima", function () {
    it("mendaftarkan penerima sebagai terverifikasi", async function () {
      const { jd, posko } = await loadFixture(deployFixture);
      await expect(jd.registerRecipient(posko.address, "Posko Desa Kuala Panduk", Role.Posko, "Pelalawan, Riau"))
        .to.emit(jd, "RecipientRegistered")
        .withArgs(posko.address, "Posko Desa Kuala Panduk", Role.Posko, "Pelalawan, Riau");
      const r = await jd.getRecipient(posko.address);
      expect(r.name).to.equal("Posko Desa Kuala Panduk");
      expect(r.role).to.equal(BigInt(Role.Posko));
      expect(r.verified).to.equal(true);
      expect(r.verifiedAt).to.be.greaterThan(0n);
      expect(await jd.getRecipientList()).to.deep.equal([posko.address]);
    });

    it("menolak alamat nol, nama kosong, dan wilayah kosong", async function () {
      const { jd, posko } = await loadFixture(deployFixture);
      await expect(jd.registerRecipient(ethers.ZeroAddress, "A", Role.Posko, "B")).to.be.revertedWithCustomError(jd, "ZeroAddress");
      await expect(jd.registerRecipient(posko.address, "", Role.Posko, "B"))
        .to.be.revertedWithCustomError(jd, "EmptyField")
        .withArgs("name");
      await expect(jd.registerRecipient(posko.address, "A", Role.Posko, ""))
        .to.be.revertedWithCustomError(jd, "EmptyField")
        .withArgs("region");
    });

    it("mencabut verifikasi tanpa menghapus riwayat, dan daftar ulang tidak menduplikasi daftar", async function () {
      const { jd, posko, vendor } = await loadFixture(seededFixture);
      await expect(jd.revokeRecipient(posko.address)).to.emit(jd, "RecipientRevoked").withArgs(posko.address);
      const r = await jd.getRecipient(posko.address);
      expect(r.verified).to.equal(false);
      expect(r.name).to.equal("Posko Desa Kuala Panduk");
      await expect(jd.revokeRecipient(posko.address))
        .to.be.revertedWithCustomError(jd, "RecipientNotVerified")
        .withArgs(posko.address);

      await jd.registerRecipient(posko.address, "Posko Kuala Panduk (baru)", Role.Posko, "Pelalawan, Riau");
      expect((await jd.getRecipient(posko.address)).verified).to.equal(true);
      expect(await jd.getRecipientList()).to.deep.equal([posko.address, vendor.address]);
    });
  });

  describe("Donasi", function () {
    it("mencatat donasi, total, donorCount, donorTotals, dan memancarkan event", async function () {
      const { jd, donor1 } = await loadFixture(seededFixture);
      await expect(jd.connect(donor1).donate(0, "Semoga cepat pulih", { value: ETH(1.5) }))
        .to.emit(jd, "DonationReceived")
        .withArgs(0n, donor1.address, ETH(1.5), "Semoga cepat pulih");

      const c = await jd.getCampaign(0);
      expect(c.totalDonated).to.equal(ETH(1.5));
      expect(c.donorCount).to.equal(1n);
      expect(await jd.donorTotals(0, donor1.address)).to.equal(ETH(1.5));
      expect(await jd.availableBalance(0)).to.equal(ETH(1.5));
      expect(await ethers.provider.getBalance(await jd.getAddress())).to.equal(ETH(1.5));

      const [d] = await jd.getDonations(0, 0, 10);
      expect(d.donor).to.equal(donor1.address);
      expect(d.amount).to.equal(ETH(1.5));
      expect(d.message).to.equal("Semoga cepat pulih");
      expect(d.blockNumber).to.equal(BigInt(await ethers.provider.getBlockNumber()));
    });

    it("donatur yang sama tidak dihitung dua kali", async function () {
      const { jd, donor1, donor2 } = await loadFixture(seededFixture);
      await jd.connect(donor1).donate(0, "", { value: ETH(1) });
      await jd.connect(donor1).donate(0, "lagi", { value: ETH(2) });
      await jd.connect(donor2).donate(0, "", { value: ETH(1) });
      const c = await jd.getCampaign(0);
      expect(c.donorCount).to.equal(2n);
      expect(c.totalDonated).to.equal(ETH(4));
      expect(await jd.donorTotals(0, donor1.address)).to.equal(ETH(3));
      expect(await jd.donationCount(0)).to.equal(3n);
      expect(await jd.getDonorCampaigns(donor1.address)).to.deep.equal([0n]);
    });

    it("mencatat daftar kampanye per donatur tanpa duplikat", async function () {
      const { jd, donor1 } = await loadFixture(seededFixture);
      await jd.connect(donor1).donate(1, "", { value: ETH(1) });
      await jd.connect(donor1).donate(0, "", { value: ETH(1) });
      await jd.connect(donor1).donate(1, "", { value: ETH(1) });
      expect(await jd.getDonorCampaigns(donor1.address)).to.deep.equal([1n, 0n]);
    });

    it("menolak nilai 0", async function () {
      const { jd, donor1 } = await loadFixture(seededFixture);
      await expect(jd.connect(donor1).donate(0, "")).to.be.revertedWithCustomError(jd, "ZeroAmount");
    });

    it("menolak kampanye yang ditutup", async function () {
      const { jd, donor1 } = await loadFixture(seededFixture);
      await jd.setCampaignOpen(0, false);
      await expect(jd.connect(donor1).donate(0, "", { value: ETH(1) }))
        .to.be.revertedWithCustomError(jd, "CampaignClosed")
        .withArgs(0n);
    });

    it("menerima pesan tepat 140 byte, menolak 141 byte (termasuk karakter multibyte)", async function () {
      const { jd, donor1 } = await loadFixture(seededFixture);
      await expect(jd.connect(donor1).donate(0, "a".repeat(140), { value: 1n })).to.not.be.reverted;
      await expect(jd.connect(donor1).donate(0, "a".repeat(141), { value: 1n }))
        .to.be.revertedWithCustomError(jd, "MessageTooLong")
        .withArgs(141n, 140n);
      // "é" = 2 byte UTF-8 → 71 karakter = 142 byte
      await expect(jd.connect(donor1).donate(0, "é".repeat(71), { value: 1n }))
        .to.be.revertedWithCustomError(jd, "MessageTooLong")
        .withArgs(142n, 140n);
    });

    it("paginasi getDonations", async function () {
      const { jd, donor1 } = await loadFixture(seededFixture);
      for (let i = 1; i <= 5; i++) await jd.connect(donor1).donate(0, `#${i}`, { value: BigInt(i) });
      const page = await jd.getDonations(0, 1, 2);
      expect(page.map((d) => d.message)).to.deep.equal(["#2", "#3"]);
      expect((await jd.getDonations(0, 3, 100)).map((d) => d.message)).to.deep.equal(["#4", "#5"]);
      expect(await jd.getDonations(0, 5, 10)).to.deep.equal([]);
      expect(await jd.getDonations(0, 50, 10)).to.deep.equal([]);
    });

    it("mengirim ETH langsung ke contract ditolak (tidak ada receive/fallback)", async function () {
      const { jd, donor1 } = await loadFixture(seededFixture);
      await expect(donor1.sendTransaction({ to: await jd.getAddress(), value: ETH(1) })).to.be.reverted;
      await expect(donor1.sendTransaction({ to: await jd.getAddress(), value: ETH(1), data: "0x12345678" })).to.be.reverted;
      expect(await ethers.provider.getBalance(await jd.getAddress())).to.equal(0n);
    });
  });

  describe("Penyaluran", function () {
    it("pengelola menyalurkan ke penerima terverifikasi: saldo penerima bertambah tepat", async function () {
      const { jd, manager, vendor } = await loadFixture(fundedFixture);
      const amount = ETH(1.25);
      const purpose = "200 paket masker N95 dan obat ISPA";
      const tx = jd.connect(manager).disburse(0, vendor.address, amount, purpose, "https://drive.example/nota", PROOF);
      await expect(tx).to.emit(jd, "FundsDisbursed").withArgs(0n, 0n, vendor.address, amount, purpose, PROOF);
      await expect(tx).to.changeEtherBalances([vendor, jd], [amount, -amount]);

      const c = await jd.getCampaign(0);
      expect(c.totalDisbursed).to.equal(amount);
      expect(await jd.availableBalance(0)).to.equal(ETH(5) - amount);
      expect(await jd.recipientTotalReceived(vendor.address)).to.equal(amount);

      const d = await jd.getDisbursement(0);
      expect(d.campaignId).to.equal(0n);
      expect(d.recipient).to.equal(vendor.address);
      expect(d.purpose).to.equal(purpose);
      expect(d.proofHash).to.equal(PROOF);
      expect(d.confirmed).to.equal(false);
      expect(await jd.getCampaignDisbursementIds(0)).to.deep.equal([0n]);
      expect((await jd.getCampaignDisbursements(0)).length).to.equal(1);
      expect(await jd.getRecipientDisbursementIds(vendor.address)).to.deep.equal([0n]);
      expect((await jd.getRecipientDisbursements(vendor.address))[0].amount).to.equal(amount);
    });

    it("hanya pengelola kampanye itu yang bisa menyalurkan", async function () {
      const { jd, admin, manager2, stranger, posko } = await loadFixture(fundedFixture);
      for (const s of [admin, manager2, stranger]) {
        await expect(jd.connect(s).disburse(0, posko.address, ETH(1), "x", "y", PROOF))
          .to.be.revertedWithCustomError(jd, "NotManager")
          .withArgs(0n, s.address);
      }
    });

    it("pengelola baru langsung berwenang, pengelola lama tidak lagi", async function () {
      const { jd, manager, manager2, posko } = await loadFixture(fundedFixture);
      await jd.setCampaignManager(0, manager2.address);
      await expect(jd.connect(manager).disburse(0, posko.address, ETH(1), "x", "y", PROOF)).to.be.revertedWithCustomError(
        jd,
        "NotManager"
      );
      await expect(jd.connect(manager2).disburse(0, posko.address, ETH(1), "x", "y", PROOF)).to.emit(jd, "FundsDisbursed");
    });

    it("menolak penerima yang belum diverifikasi atau sudah dicabut", async function () {
      const { jd, manager, stranger, posko } = await loadFixture(fundedFixture);
      await expect(jd.connect(manager).disburse(0, stranger.address, ETH(1), "x", "y", PROOF))
        .to.be.revertedWithCustomError(jd, "RecipientNotVerified")
        .withArgs(stranger.address);
      await jd.revokeRecipient(posko.address);
      await expect(jd.connect(manager).disburse(0, posko.address, ETH(1), "x", "y", PROOF))
        .to.be.revertedWithCustomError(jd, "RecipientNotVerified")
        .withArgs(posko.address);
    });

    it("menolak nominal 0 dan nominal melebihi sisa dana", async function () {
      const { jd, manager, posko } = await loadFixture(fundedFixture);
      await expect(jd.connect(manager).disburse(0, posko.address, 0, "x", "y", PROOF)).to.be.revertedWithCustomError(jd, "ZeroAmount");
      await expect(jd.connect(manager).disburse(0, posko.address, ETH(5) + 1n, "x", "y", PROOF))
        .to.be.revertedWithCustomError(jd, "InsufficientBalance")
        .withArgs(0n, ETH(5) + 1n, ETH(5));
      await jd.connect(manager).disburse(0, posko.address, ETH(5), "habis", "y", PROOF);
      await expect(jd.connect(manager).disburse(0, posko.address, 1n, "x", "y", PROOF))
        .to.be.revertedWithCustomError(jd, "InsufficientBalance")
        .withArgs(0n, 1n, 0n);
    });

    it("dana kampanye A tidak bisa dipakai kampanye B", async function () {
      const { jd, manager2, posko } = await loadFixture(fundedFixture);
      // Kalteng (id 1) hanya punya 1 ETH walau contract menyimpan 6 ETH
      expect(await ethers.provider.getBalance(await jd.getAddress())).to.equal(ETH(6));
      await expect(jd.connect(manager2).disburse(1, posko.address, ETH(2), "x", "y", PROOF))
        .to.be.revertedWithCustomError(jd, "InsufficientBalance")
        .withArgs(1n, ETH(2), ETH(1));
      await jd.connect(manager2).disburse(1, posko.address, ETH(1), "x", "y", PROOF);
      expect(await jd.availableBalance(0)).to.equal(ETH(5));
      expect(await jd.availableBalance(1)).to.equal(0n);
    });

    it("menolak tujuan, link bukti, atau hash bukti kosong", async function () {
      const { jd, manager, posko } = await loadFixture(fundedFixture);
      const m = jd.connect(manager);
      await expect(m.disburse(0, posko.address, 1n, "", "y", PROOF)).to.be.revertedWithCustomError(jd, "EmptyField").withArgs("purpose");
      await expect(m.disburse(0, posko.address, 1n, "x", "", PROOF)).to.be.revertedWithCustomError(jd, "EmptyField").withArgs("proofURI");
      await expect(m.disburse(0, posko.address, 1n, "x", "y", ethers.ZeroHash))
        .to.be.revertedWithCustomError(jd, "EmptyField")
        .withArgs("proofHash");
    });

    it("kampanye yang ditutup tetap bisa menyalurkan sisa dana", async function () {
      const { jd, manager, posko } = await loadFixture(fundedFixture);
      await jd.setCampaignOpen(0, false);
      await expect(jd.connect(manager).disburse(0, posko.address, ETH(5), "sisa dana", "y", PROOF)).to.changeEtherBalance(
        posko,
        ETH(5)
      );
      expect(await jd.availableBalance(0)).to.equal(0n);
    });

    it("transfer yang ditolak penerima membatalkan seluruh penyaluran (TransferFailed)", async function () {
      const { jd, manager } = await loadFixture(fundedFixture);
      const mal = await (await ethers.getContractFactory("MaliciousRecipient")).deploy(await jd.getAddress());
      await jd.registerRecipient(await mal.getAddress(), "Penerima menolak", Role.Lembaga, "Riau");
      await mal.setMode(3, 0, 0); // Reject
      await expect(jd.connect(manager).disburse(0, await mal.getAddress(), ETH(1), "x", "y", PROOF)).to.be.revertedWithCustomError(
        jd,
        "TransferFailed"
      );
      expect(await jd.availableBalance(0)).to.equal(ETH(5));
      expect(await jd.disbursementCount()).to.equal(0n);
    });
  });

  describe("Konfirmasi penerima", function () {
    async function disbursedFixture() {
      const ctx = await fundedFixture();
      await ctx.jd.connect(ctx.manager).disburse(0, ctx.vendor.address, ETH(1), "Masker N95", "https://bukti", PROOF);
      return ctx;
    }

    it("penerima yang benar mengonfirmasi dengan catatan", async function () {
      const { jd, vendor } = await loadFixture(disbursedFixture);
      await expect(jd.connect(vendor).confirmReceipt(0, "Diterima lengkap, 200 paket"))
        .to.emit(jd, "ReceiptConfirmed")
        .withArgs(0n, vendor.address, "Diterima lengkap, 200 paket");
      const d = await jd.getDisbursement(0);
      expect(d.confirmed).to.equal(true);
      expect(d.confirmedAt).to.be.greaterThan(0n);
      expect(d.confirmedBlock).to.be.greaterThan(0n);
      expect(d.confirmationNote).to.equal("Diterima lengkap, 200 paket");
    });

    it("hanya penerima dari penyaluran itu yang bisa mengonfirmasi", async function () {
      const { jd, posko, manager, admin } = await loadFixture(disbursedFixture);
      for (const s of [posko, manager, admin]) {
        await expect(jd.connect(s).confirmReceipt(0, "palsu"))
          .to.be.revertedWithCustomError(jd, "NotRecipient")
          .withArgs(0n, s.address);
      }
    });

    it("tidak bisa mengonfirmasi dua kali", async function () {
      const { jd, vendor } = await loadFixture(disbursedFixture);
      await jd.connect(vendor).confirmReceipt(0, "ok");
      await expect(jd.connect(vendor).confirmReceipt(0, "lagi")).to.be.revertedWithCustomError(jd, "AlreadyConfirmed").withArgs(0n);
    });

    it("penerima yang sudah dicabut tetap bisa mengonfirmasi penyaluran lama", async function () {
      const { jd, vendor } = await loadFixture(disbursedFixture);
      await jd.revokeRecipient(vendor.address);
      await expect(jd.connect(vendor).confirmReceipt(0, "ok")).to.emit(jd, "ReceiptConfirmed");
    });

    it("menolak id penyaluran yang tidak ada", async function () {
      const { jd, vendor } = await loadFixture(disbursedFixture);
      await expect(jd.connect(vendor).confirmReceipt(7, "x")).to.be.revertedWithCustomError(jd, "DisbursementNotFound").withArgs(7n);
      await expect(jd.getDisbursement(7)).to.be.revertedWithCustomError(jd, "DisbursementNotFound");
    });
  });

  describe("Keamanan", function () {
    async function attackFixture() {
      const ctx = await seededFixture();
      const { jd, donor1, donor2 } = ctx;
      const mal = await (await ethers.getContractFactory("MaliciousRecipient")).deploy(await jd.getAddress());
      const malAddr = await mal.getAddress();
      // Kontrak jahat dijadikan pengelola kampanye baru SEKALIGUS penerima terverifikasi,
      // jadi hanya nonReentrant yang menghalangi pemanggilan ulang.
      await jd.createCampaign("Kampanye uji serangan", "Riau", "", ethers.ZeroHash, malAddr);
      await jd.registerRecipient(malAddr, "Penerima jahat", Role.Lembaga, "Riau");
      await jd.connect(donor1).donate(2, "", { value: ETH(4) });
      await jd.connect(donor2).donate(0, "", { value: ETH(3) }); // dana kampanye lain di contract yang sama
      return { ...ctx, mal, malAddr };
    }

    it("reentrancy: panggilan ulang diblokir, hanya satu penyaluran yang terjadi", async function () {
      const { jd, mal, malAddr } = await loadFixture(attackFixture);
      await mal.setMode(1, 2, ETH(1)); // ReenterAndSwallow
      await expect(mal.startDisburse(2, ETH(1))).to.changeEtherBalance(mal, ETH(1));

      expect(await mal.reentryAttempts()).to.equal(1n);
      expect(await mal.reentryBlocked()).to.equal(true);
      const selector = jd.interface.getError("ReentrancyGuardReentrantCall").selector;
      expect(await mal.lastRevertData()).to.equal(selector);

      expect(await jd.disbursementCount()).to.equal(1n);
      expect((await jd.getCampaign(2)).totalDisbursed).to.equal(ETH(1));
      expect(await jd.recipientTotalReceived(malAddr)).to.equal(ETH(1));
      expect(await ethers.provider.getBalance(await jd.getAddress())).to.equal(await sumAvailable(jd));
    });

    it("reentrancy: jika kegagalan diteruskan, seluruh transaksi dibatalkan", async function () {
      const { jd, mal } = await loadFixture(attackFixture);
      await mal.setMode(2, 2, ETH(1)); // ReenterAndBubble
      await expect(mal.startDisburse(2, ETH(1))).to.be.revertedWithCustomError(jd, "TransferFailed");
      expect(await jd.disbursementCount()).to.equal(0n);
      expect(await jd.availableBalance(2)).to.equal(ETH(4));
    });

    it("penerima biasa (mode Accept) menerima dana tanpa reentry", async function () {
      const { mal } = await loadFixture(attackFixture);
      await mal.setMode(0, 0, 0);
      await expect(mal.startDisburse(2, ETH(2))).to.changeEtherBalance(mal, ETH(2));
      expect(await mal.reentryAttempts()).to.equal(0n);
    });

    it("admin tidak punya jalan untuk menarik saldo contract", async function () {
      const { jd, admin } = await loadFixture(fundedFixture);
      const names = jd.interface.fragments.filter((f) => f.type === "function").map((f) => f.name);
      for (const banned of ["withdraw", "emergencyWithdraw", "sweep", "rescue", "refund", "claim"]) {
        expect(names).to.not.include(banned);
      }
      // Satu-satunya fungsi non-view yang bisa mengurangi saldo adalah disburse — dan admin bukan manager.
      await expect(jd.connect(admin).disburse(0, admin.address, ETH(1), "x", "y", PROOF)).to.be.revertedWithCustomError(
        jd,
        "NotManager"
      );
      // Admin yang menjadikan dirinya pengelola tetap tidak bisa mengirim ke dirinya sendiri (belum terverifikasi).
      await jd.setCampaignManager(0, admin.address);
      await expect(jd.connect(admin).disburse(0, admin.address, ETH(1), "x", "y", PROOF)).to.be.revertedWithCustomError(
        jd,
        "RecipientNotVerified"
      );
      expect(await ethers.provider.getBalance(await jd.getAddress())).to.equal(ETH(6));
    });

    it("invariant: saldo contract == Σ(totalDonated - totalDisbursed) setelah rangkaian acak", async function () {
      const { jd, admin, manager, manager2, posko, vendor, donor1, donor2, donor3 } = await loadFixture(seededFixture);
      await jd.createCampaign("Karhutla Sumsel 2026", "Ogan Komering Ilir, Sumatera Selatan", "", ethers.ZeroHash, manager.address);
      const managers = [manager, manager2, manager];
      const donors = [donor1, donor2, donor3, admin];
      const recipients = [posko, vendor];

      // PRNG deterministik (mulberry32) agar test bisa diulang.
      let seed = 0x4a4a44;
      const rand = () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const pick = (arr) => arr[Math.floor(rand() * arr.length)];

      let ops = { donate: 0, disburse: 0 };
      for (let step = 0; step < 60; step++) {
        const cid = Math.floor(rand() * 3);
        if (rand() < 0.55) {
          const value = BigInt(Math.floor(rand() * 1e6) + 1) * 10n ** 12n;
          await jd.connect(pick(donors)).donate(cid, `donasi ${step}`, { value });
          ops.donate++;
        } else {
          const available = await jd.availableBalance(cid);
          if (available === 0n) continue;
          const amount = (available * BigInt(Math.floor(rand() * 100) + 1)) / 100n || available;
          await jd.connect(managers[cid]).disburse(cid, pick(recipients).address, amount, `salur ${step}`, "ipfs://bukti", PROOF);
          ops.disburse++;
        }
        expect(await ethers.provider.getBalance(await jd.getAddress())).to.equal(await sumAvailable(jd));
      }
      expect(ops.donate).to.be.greaterThan(10);
      expect(ops.disburse).to.be.greaterThan(10);

      // Total di sisi penerima cocok dengan total tersalurkan.
      let disbursed = 0n;
      for (let i = 0n; i < 3n; i++) disbursed += (await jd.getCampaign(i)).totalDisbursed;
      const received = (await jd.recipientTotalReceived(posko.address)) + (await jd.recipientTotalReceived(vendor.address));
      expect(received).to.equal(disbursed);
    });
  });

  describe("View", function () {
    it("getRecipient untuk alamat tak dikenal mengembalikan data kosong", async function () {
      const { jd, stranger } = await loadFixture(deployFixture);
      const r = await jd.getRecipient(stranger.address);
      expect(r.verified).to.equal(false);
      expect(r.name).to.equal("");
      expect(await jd.getRecipientDisbursements(stranger.address)).to.deep.equal([]);
      expect(await jd.getDonorCampaigns(stranger.address)).to.deep.equal([]);
    });

    it("event FundsDisbursed bisa difilter berdasarkan kampanye (untuk timeline frontend)", async function () {
      const { jd, manager, manager2, posko } = await loadFixture(fundedFixture);
      await jd.connect(manager).disburse(0, posko.address, ETH(1), "a", "u", PROOF);
      await jd.connect(manager2).disburse(1, posko.address, ETH(1), "b", "u", PROOF);
      await jd.connect(manager).disburse(0, posko.address, ETH(1), "c", "u", PROOF);
      const logs = await jd.queryFilter(jd.filters.FundsDisbursed(null, 0n));
      expect(logs.map((l) => l.args.purpose)).to.deep.equal(["a", "c"]);
      await expect(jd.connect(manager).disburse(0, posko.address, 1n, "d", "u", PROOF))
        .to.emit(jd, "FundsDisbursed")
        .withArgs(3n, 0n, posko.address, 1n, "d", anyValue);
    });
  });
});
