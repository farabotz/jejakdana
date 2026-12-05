// Data demo lokal JejakDana. Dipakai bersama oleh seed.js, check.js, dan test E2E
// supaya angka yang diharapkan selalu sama dengan yang ditulis ke chain.
// Semua nama orang, nomor nota, dan isi bukti FIKTIF.

const Role = { Posko: 0, Relawan: 1, Vendor: 2, Penyintas: 3, Lembaga: 4 };

// Indeks akun Hardhat (npx hardhat node). Akun #0 = admin/deployer.
const accounts = {
  admin: 0,
  managerRiau: 1,
  managerKalteng: 2,
  managerSumsel: 2,
  posko: 3,
  relawan: 4,
  vendor: 5,
  penyintas: 6,
  klinik: 7,
  donors: [8, 9, 10, 11, 12],
};

const campaigns = [
  {
    title: "Karhutla Riau 2026",
    region: "Pelalawan, Riau",
    metadataFile: "kampanye/riau.json",
    manager: "managerRiau",
  },
  {
    title: "Karhutla Kalimantan Tengah 2026",
    region: "Pulang Pisau, Kalimantan Tengah",
    metadataFile: "kampanye/kalteng.json",
    manager: "managerKalteng",
  },
  {
    title: "Karhutla Sumatera Selatan 2026",
    region: "Ogan Komering Ilir, Sumatera Selatan",
    metadataFile: "kampanye/sumsel.json",
    manager: "managerSumsel",
  },
  { title: "Gempa Bumi Sulawesi Barat 2026", region: "Mamuju, Sulawesi Barat", metadataFile: "kampanye/gempa-sulbar.json", manager: "managerRiau" },
  { title: "Tsunami Pesisir Selatan Banten 2026", region: "Pandeglang, Banten", metadataFile: "kampanye/tsunami-banten.json", manager: "managerRiau" },
  { title: "Tanah Longsor Banjarnegara 2026", region: "Banjarnegara, Jawa Tengah", metadataFile: "kampanye/longsor-banjarnegara.json", manager: "managerKalteng" },
  { title: "Banjir Demak 2026", region: "Demak, Jawa Tengah", metadataFile: "kampanye/banjir-demak.json", manager: "managerKalteng" },
];

const recipients = [
  { key: "posko", name: "Posko Desa Kuala Panduk", role: Role.Posko, region: "Pelalawan, Riau" },
  { key: "relawan", name: "Masyarakat Peduli Api Desa Garantung", role: Role.Relawan, region: "Pulang Pisau, Kalimantan Tengah" },
  { key: "vendor", name: "CV Napas Sehat Logistik", role: Role.Vendor, region: "Pekanbaru, Riau" },
  { key: "penyintas", name: "Keluarga Bapak Sutrisno", role: Role.Penyintas, region: "Ogan Komering Ilir, Sumatera Selatan" },
  { key: "klinik", name: "Klinik Pratama Desa Pedamaran", role: Role.Lembaga, region: "Ogan Komering Ilir, Sumatera Selatan" },
];

// Urutan langkah = urutan kronologis. `days` = jeda waktu (hari) sebelum langkah dijalankan.
const steps = [
  { type: "donate", campaign: 0, donor: 0, eth: "1.5", message: "Semoga warga Pelalawan cepat pulih", days: 0.2 },
  { type: "donate", campaign: 0, donor: 1, eth: "0.8", message: "Untuk masker anak-anak", days: 0.3 },
  { type: "donate", campaign: 1, donor: 2, eth: "1.2", message: "Salam dari Bandung", days: 0.5 },
  { type: "donate", campaign: 2, donor: 0, eth: "0.6", message: "", days: 0.4 },
  { type: "donate", campaign: 0, donor: 3, eth: "0.5", message: "Tetap semangat, relawan!", days: 1 },
  { type: "donate", campaign: 2, donor: 4, eth: "0.7", message: "Untuk keluarga yang rumahnya terbakar", days: 0.6 },
  { type: "donate", campaign: 1, donor: 1, eth: "0.4", message: "", days: 0.8 },
  {
    type: "disburse",
    campaign: 0,
    recipient: "vendor",
    eth: "1.2",
    purpose: "200 pak masker N95, 150 strip obat ISPA, dan 40 botol tetes mata untuk Posko Kuala Panduk",
    proofFile: "bukti/nota-masker-obat-riau.txt",
    days: 1.5,
  },
  {
    type: "disburse",
    campaign: 0,
    recipient: "posko",
    eth: "0.9",
    purpose: "Logistik dapur umum 7 hari: beras, minyak, telur, air galon, dan LPG",
    proofFile: "bukti/belanja-dapur-umum-kuala-panduk.txt",
    days: 0.4,
  },
  { type: "confirm", disbursement: 0, note: "Pembayaran diterima, barang sudah dikirim ke posko pada pagi hari", days: 0.5 },
  { type: "donate", campaign: 0, donor: 2, eth: "0.3", message: "Tambahan untuk dapur umum", days: 0.7 },
  {
    type: "disburse",
    campaign: 1,
    recipient: "relawan",
    eth: "1.0",
    purpose: "Sewa 2 pompa air portabel 10 hari, 8 gulung selang, dan 400 liter solar untuk pembasahan gambut",
    proofFile: "bukti/sewa-pompa-pemadaman-kalteng.txt",
    days: 1,
  },
  { type: "confirm", disbursement: 1, note: "Logistik diterima lengkap dan sudah dimasak untuk 320 warga", days: 0.6 },
  {
    type: "disburse",
    campaign: 2,
    recipient: "penyintas",
    eth: "0.5",
    purpose: "Bantuan tunai perbaikan dapur dan atap rumah yang terbakar",
    proofFile: "bukti/bantuan-perbaikan-rumah-oki.txt",
    days: 1.2,
  },
  { type: "close", campaign: 2, days: 0.3 },
  { type: "confirm", disbursement: 3, note: "Terima kasih, atap dapur sudah mulai diperbaiki", days: 0.8 },
  {
    type: "disburse",
    campaign: 2,
    recipient: "klinik",
    eth: "0.4",
    purpose: "Pemeriksaan ISPA gratis untuk 150 warga dan 600 lembar masker",
    proofFile: "bukti/layanan-ispa-oki.txt",
    days: 1,
  },
  { type: "donate", campaign: 1, donor: 3, eth: "0.25", message: "Untuk relawan pemadam", days: 0.5 },
];

/** Ringkasan yang diharapkan setelah seed (string ETH desimal, dihitung tanpa float). */
function expectedSummary(parseEther) {
  const donated = campaigns.map(() => 0n);
  const disbursed = campaigns.map(() => 0n);
  const donors = campaigns.map(() => new Set());
  const open = campaigns.map(() => true);
  let disbursementCount = 0;
  let confirmedCount = 0;
  for (const s of steps) {
    if (s.type === "donate") {
      donated[s.campaign] += parseEther(s.eth);
      donors[s.campaign].add(s.donor);
    } else if (s.type === "disburse") {
      disbursed[s.campaign] += parseEther(s.eth);
      disbursementCount++;
    } else if (s.type === "confirm") {
      confirmedCount++;
    } else if (s.type === "close") {
      open[s.campaign] = false;
    }
  }
  return {
    campaignCount: campaigns.length,
    recipientCount: recipients.length,
    disbursementCount,
    confirmedCount,
    perCampaign: campaigns.map((c, i) => ({
      title: c.title,
      donated: donated[i],
      disbursed: disbursed[i],
      available: donated[i] - disbursed[i],
      donorCount: donors[i].size,
      open: open[i],
    })),
    totalDonated: donated.reduce((a, b) => a + b, 0n),
    totalDisbursed: disbursed.reduce((a, b) => a + b, 0n),
  };
}

module.exports = { Role, accounts, campaigns, recipients, steps, expectedSummary };
