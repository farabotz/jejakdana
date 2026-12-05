// Menjalankan test dengan REPORT_GAS=true (lintas platform, termasuk Windows PowerShell/CMD),
// lalu menyimpan ringkasannya ke docs/GAS_REPORT.md.
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const raw = path.join(root, "docs", "gas-report.raw.md");
const out = path.join(root, "docs", "GAS_REPORT.md");

const result = spawnSync("npx", ["hardhat", "test"], {
  cwd: root,
  stdio: "inherit",
  shell: true,
  env: { ...process.env, REPORT_GAS: "true" },
});
if (result.status !== 0) process.exit(result.status ?? 1);
if (!fs.existsSync(raw)) {
  console.error("Laporan gas tidak ditemukan:", raw);
  process.exit(1);
}

const header = [
  "# Laporan Gas JejakDana",
  "",
  `Dihasilkan otomatis oleh \`npm run gas\` pada ${new Date().toISOString().slice(0, 10)}.`,
  "Angka gas berasal dari seluruh test di `test/JejakDana.test.js` (Hardhat Network, optimizer 200 runs).",
  "Kolom biaya (USD) kosong karena tidak memakai API harga; untuk Sepolia ETH tidak bernilai uang.",
  "",
].join("\n");
fs.writeFileSync(out, header + "\n" + fs.readFileSync(raw, "utf8"));
fs.rmSync(raw);
console.log("Laporan gas disimpan ke docs/GAS_REPORT.md");
