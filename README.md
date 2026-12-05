# JejakDana

Platform donasi transparan untuk penyintas bencana: karhutla, gempa bumi, tsunami, tanah longsor, dan banjir. Semua aliran dana dicatat di blockchain Ethereum (Sepolia), sehingga siapa pun, tanpa login dan tanpa wallet, bisa melacak:

```
Donatur → Kampanye bencana → Penerima terverifikasi → Bukti penyaluran → Konfirmasi penerima
```

Proyek kuliah **CTJ483 Pengembangan Aplikasi Blockchain**, Kelompok 4, Telkom University Kampus Jakarta.

## Keputusan desain utama

- **Tidak ada** target dana, deadline, all-or-nothing, pembatalan, atau refund. Berapa pun donasi yang masuk tetap disalurkan.
- Dana hanya bisa keluar ke **alamat penerima yang diverifikasi admin**, lewat `disburse()` oleh pengelola kampanye.
- Setiap penyaluran wajib punya **tujuan**, **link bukti**, dan **keccak256 isi file bukti** (disimpan on-chain).
- Penerima **mengonfirmasi** penerimaan dari wallet-nya sendiri.
- Tidak ada `receive()`/`fallback()` dan tidak ada fungsi penarikan admin.

## Arsitektur singkat

| Komponen | Teknologi |
|---|---|
| Smart contract | Solidity 0.8.28, OpenZeppelin 5.6.1 (`Ownable`, `ReentrancyGuard`), custom error |
| Tooling | Hardhat 2.30.0 + hardhat-toolbox 6.1.2 (ethers v6, chai, gas reporter, coverage, verify) |
| Frontend | HTML + CSS + JavaScript ES modules tanpa build tool, ethers 6.17.0 dari CDN |
| Wallet | MetaMask (hanya untuk menulis; membaca memakai RPC publik) |
| Bukti | File off-chain (link Drive/IPFS) + hash keccak256 on-chain, dihitung di browser |

Detail: [docs/ARSITEKTUR.md](docs/ARSITEKTUR.md). Perubahan dari rancangan Tugas 5: [docs/PERUBAHAN_DARI_TUGAS5.md](docs/PERUBAHAN_DARI_TUGAS5.md).

```
contracts/JejakDana.sol            smart contract utama
contracts/test/MaliciousRecipient.sol  penyerang reentrancy (khusus test)
scripts/                           deploy, seed, check, verify, gas report
test/JejakDana.test.js             40 unit test contract
tests-e2e/                         uji Playwright frontend (publik + 4 peran + error)
frontend/                          situs statis (siap di-hosting)
docs/                              arsitektur, panduan demo, laporan gas
```

## Prasyarat

- Node.js LTS 20 atau 22 (diuji dengan 22.23.4)
- MetaMask di browser (untuk demo transaksi)
- Windows: semua perintah di bawah jalan di PowerShell maupun CMD

```powershell
npm install
```

## Menjalankan lokal

Terminal 1:

```powershell
npm run node
```

Terminal 2:

```powershell
npm run deploy:local   # deploy + tulis frontend/config.js
npm run seed:local     # 3 kampanye, 5 penerima, donasi, penyaluran, konfirmasi
npm run check:local    # memastikan data on-chain sama dengan data seed
npm run serve          # http://127.0.0.1:5173 (frontend + API panel, data API di .data/)
```

Buka `http://127.0.0.1:5173` untuk halaman awal; aplikasinya di `/app.html`. Mode publik langsung menampilkan data tanpa MetaMask. Cara impor akun demo dan skenario lengkap ada di [docs/PANDUAN_DEMO.md](docs/PANDUAN_DEMO.md).

> Data Hardhat lokal hilang setiap kali `npm run node` dihentikan. Jalankan lagi `deploy:local` dan `seed:local` setelah restart.

## Login panel admin dan pengelola

Donasi dan semua halaman publik tidak perlu login. Hanya Panel admin dan Panel pengelola yang memakai email dan password, dengan dua pintu masuk terpisah: `app.html#/admin/masuk` dan `app.html#/pengelola/masuk`.

- **Akun admin pertama** dibuat di halaman masuk admin oleh wallet pemilik contract (tanda tangan pesan di MetaMask, gratis, bukan transaksi). Setelah ada admin, pintu ini tertutup.
- **Akun pengelola** didaftarkan admin (email + wallet). Pengelola mengaktifkannya sendiri dengan tanda tangan dari wallet itu, jadi admin tidak pernah tahu password-nya. Lupa password diatur ulang dengan cara yang sama.
- **Otorisasi:** pengelola hanya bisa mengelola kampanye yang di contract tercatat dengan wallet tertautnya. Transaksi on-chain (buat kampanye, verifikasi penerima, penyaluran) tetap ditandatangani wallet di MetaMask, jadi contract tetap penjaga terakhir.
- **Foto lokasi:** admin (semua kampanye) dan pengelola (kampanye miliknya) bisa mengunggah foto JPEG/PNG/WebP. Foto diperkecil dan disimpan ulang di browser sehingga metadata EXIF, termasuk GPS, terbuang. Foto tampil di halaman kampanye beserta sidik jari SHA-256-nya. Foto disimpan di luar blockchain.
- **Server:** Vercel Functions di `frontend/api/` dengan penyimpanan Vercel Blob privat. Password di-hash bcrypt, sesi berupa JWT di cookie HttpOnly + SameSite=Strict (8 jam), percobaan login gagal dikunci 15 menit setelah 5 kali. Variabel lingkungan: `AUTH_SECRET` dan `BLOB_READ_WRITE_TOKEN`.

## Pengujian

| Perintah | Isi |
|---|---|
| `npm test` | 40 unit test contract |
| `npm run coverage` | coverage (`JejakDana.sol`: 100% statement, branch, function, line) |
| `npm run gas` | test dengan gas reporter, hasil ke [docs/GAS_REPORT.md](docs/GAS_REPORT.md) |
| `npm run test:e2e` | 18 uji Playwright: mode publik, verifikasi bukti, HP 375px, keyboard, alur 4 peran, pesan error |

`test:e2e` menyalakan node Hardhat dan server statis sendiri jika belum jalan, lalu men-deploy contract baru dan seed. Jika `frontend/config.js` sedang berisi config Sepolia, file itu dicadangkan dan dikembalikan setelah test selesai. Browser untuk Playwright dipasang sekali dengan `npx playwright install chromium`.

Uji alur peran di E2E memakai wallet tiruan yang meneruskan transaksi ke node Hardhat (akun bawaan Hardhat sudah tidak terkunci). Ini menguji UI dan contract dari ujung ke ujung, tetapi bukan MetaMask itu sendiri. Uji dengan MetaMask asli dilakukan manual mengikuti panduan demo.

## Deploy ke Sepolia

1. Salin `.env.example` menjadi `.env`, lalu isi sendiri:
   - `SEPOLIA_RPC_URL`: RPC Alchemy/Infura
   - `PRIVATE_KEY`: wallet **khusus testnet** yang berisi Sepolia ETH dari faucet (jangan wallet utama)
   - `ETHERSCAN_API_KEY`: untuk verifikasi source code
   - `PUBLIC_SEPOLIA_RPC`: RPC publik tanpa kunci yang ditulis ke `config.js` (dibaca browser)
2. Deploy dan verifikasi:

```powershell
npm run deploy:sepolia   # tulis deployments/sepolia.json + frontend/config.js
npm run verify:sepolia   # source code terbaca publik di Etherscan
npm run seed:sepolia     # opsional: buat 3 kampanye karhutla (kampanye bencana lain dibuat lewat Panel admin)
```

Skrip deploy **menolak** chainId selain 31337 (lokal) dan 11155111 (Sepolia), jadi mainnet tidak mungkin terpakai. Skrip juga berhenti dengan pesan jelas bila `PRIVATE_KEY` kosong atau saldo 0.

Untuk berpindah config frontend tanpa deploy ulang: `node scripts/use-config.js sepolia` atau `node scripts/use-config.js localhost`.

**Alamat contract Sepolia:** [`0xab3a08a1dcbfC17bF59a93C3Ee63955F30EEF0a3`](https://sepolia.etherscan.io/address/0xab3a08a1dcbfC17bF59a93C3Ee63955F30EEF0a3#code) (source code terverifikasi, blok 12273667).

**Situs live:** https://jejakdana.vercel.app. **Semua link Etherscan** (contract, deploy, kampanye, penerima, donasi, penyaluran, konfirmasi, file bukti): [docs/BUKTI_ONCHAIN.md](docs/BUKTI_ONCHAIN.md).

## Hosting frontend

Folder `frontend/` adalah situs statis tanpa build. Pastikan `frontend/config.js` berisi config Sepolia sebelum hosting.

**Vercel:** Import repo → Root Directory `frontend` → Framework Preset `Other` → Build Command dikosongkan → Deploy. Header keamanan dan cache sudah diatur di `frontend/vercel.json`.

**GitHub Pages:** workflow `.github/workflows/pages.yml` sudah disiapkan. Aktifkan di Settings → Pages → Source: GitHub Actions, lalu push ke branch `main`.

**URL hosting:** belum ada. Isi setelah hosting.

Catatan: `frontend/config.js` sengaja ikut di-commit karena hanya berisi data publik (alamat contract, ABI, RPC publik).

## Batasan (jujur)

- Blockchain hanya membuktikan dana berpindah ke **alamat wallet**. Penyaluran fisik dari posko ke penyintas (mil terakhir) tetap terjadi off-chain. Mitigasinya: verifikasi penerima, bukti wajib, dan konfirmasi penerima.
- Dana dalam satu kampanye tercampur (fungible). Fitur **Lacak donasi saya** menampilkan **estimasi proporsional**, bukan jejak koin per koin, dan diberi label "estimasi".
- Hash membuktikan file bukti tidak diganti, bukan bahwa isinya benar.
- ETH di Sepolia adalah ETH uji dan tidak bernilai uang. Semua nama, nota, dan bukti pada data seed adalah **fiktif**.

## Keamanan

- `.env` masuk `.gitignore`; private key tidak pernah dicetak atau ditulis ke file lain.
- Frontend tidak menyimpan key atau API key rahasia.
- Semua teks dari chain di-escape sebelum masuk HTML; link bukti hanya diterima jika `http(s)`, `ipfs://`, atau path relatif.
- `disburse()` memakai Checks-Effects-Interactions + `nonReentrant`; diuji dengan kontrak penyerang `MaliciousRecipient`.
