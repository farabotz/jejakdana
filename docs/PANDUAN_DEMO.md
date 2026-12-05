# Panduan Demo JejakDana (lokal)

## 1. Siapkan chain lokal dan data

Terminal 1 (biarkan tetap jalan):

```powershell
npm run node
```

Terminal 2:

```powershell
npm run deploy:local
npm run seed:local
npm run serve
```

Buka `http://127.0.0.1:5173` (halaman awal), lalu klik *Buka aplikasi* atau langsung ke `http://127.0.0.1:5173/app.html`. Tanpa MetaMask pun beranda aplikasi sudah menampilkan 3 kampanye, total 6,25 ETH masuk dan 4 ETH tersalurkan.

> Restart `npm run node` = data hilang. Ulangi `deploy:local` dan `seed:local`. Jika MetaMask menolak transaksi dengan error nonce setelah restart, buka MetaMask → Settings → Advanced → **Clear activity tab data**.

## 2. Tambahkan jaringan Hardhat ke MetaMask

MetaMask → pilih jaringan → **Add network** → **Add a network manually**:

| Isian | Nilai |
|---|---|
| Network name | Hardhat Lokal |
| New RPC URL | `http://127.0.0.1:8545` |
| Chain ID | `31337` |
| Currency symbol | `ETH` |

Aplikasi juga menawarkan penambahan jaringan ini otomatis saat tombol **Hubungkan MetaMask** ditekan.

## 3. Impor akun demo

Private key akun Hardhat dicetak oleh `npm run node` di Terminal 1 (akun #0 sampai #19). Kunci itu publik dan **hanya** untuk jaringan lokal: jangan pernah dipakai atau dikirimi aset di jaringan lain.

MetaMask → ikon akun → **Add account or hardware wallet** → **Import account** → tempel private key.

| Peran | Akun | Alamat |
|---|---|---|
| Admin | #0 | `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` |
| Pengelola Riau | #1 | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |
| Pengelola Kalteng & Sumsel | #2 | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` |
| Posko Desa Kuala Panduk | #3 | `0x90F79bf6EB2c4f870365E785982E1f101E93b906` |
| Masyarakat Peduli Api Desa Garantung | #4 | `0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65` |
| CV Napas Sehat Logistik | #5 | `0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc` |
| Keluarga Bapak Sutrisno | #6 | `0x976EA74026E726554dB657fA54763abd0C3a0aa9` |
| Klinik Pratama Desa Pedamaran | #7 | `0x14dC79964da2C08b23698B3D3cc7Ca32193d9955` |
| Donatur seed | #8 s.d. #12 | lihat output `npm run node` |
| Untuk demo (penerima baru) | #13 | lihat output `npm run node` |
| Untuk demo (donatur baru) | #14 | lihat output `npm run node` |

Semua nama, nota, dan bukti di data seed **fiktif**.

## 4. Skenario demo (sekitar 10 menit)

Ganti akun di MetaMask di setiap langkah; aplikasi membaca ulang peran secara otomatis dan menampilkan menu panel yang sesuai.

1. **Publik, tanpa wallet.** Beranda: ringkasan dana dan penyaluran terbaru. Buka *Karhutla Riau 2026*: diagram aliran dana, timeline penyaluran, dan tabel donasi. Tunjukkan badge "Deskripsi cocok dengan hash on-chain".
2. **Admin (akun #0).** Klik *Hubungkan MetaMask* → menu **Panel admin** muncul. Di *Daftarkan penerima*, isi alamat akun #13, nama "Posko Desa Tumbang Nusa", peran Posko, wilayah "Pulang Pisau, Kalimantan Tengah" → konfirmasi di MetaMask.
3. **Donatur (akun #14).** Buka *Karhutla Kalimantan Tengah 2026* → donasi 0,5 ETH dengan pesan. Angka *Terkumpul* naik dan donasi muncul di tabel.
4. **Pengelola (akun #2).** **Panel pengelola** → kampanye Kalteng, penerima "Posko Desa Tumbang Nusa", nominal 0,3, tujuan "Sewa pompa tambahan", link bukti `bukti/sewa-pompa-pemadaman-kalteng.txt`, lalu pilih file `frontend/bukti/sewa-pompa-pemadaman-kalteng.txt` agar hash dihitung → *Salurkan dana*.
   - Coba nominal 50 ETH: ditolak dengan pesan "Nominal melebihi sisa dana".
5. **Penerima (akun #13).** **Panel penerima** → isi catatan → *Konfirmasi dana sudah diterima*.
6. **Publik verifikasi bukti.** Putuskan wallet. Buka kampanye Kalteng → penyaluran baru berstatus *Dikonfirmasi penerima* → *Verifikasi bukti* → pilih file `sewa-pompa-pemadaman-kalteng.txt`: **Cocok ✓**. Pilih file bukti lain: **Tidak cocok ✗**.
7. **Lacak donasi saya.** Tempel alamat akun #14 → estimasi porsi di setiap penyaluran, berlabel estimasi.
8. **Tentang.** Tunjukkan batasan mil terakhir dan alamat contract.

## 5. Hal yang layak ditunjukkan ke dosen

- Kirim ETH langsung ke alamat contract dari MetaMask → ditolak (tidak ada `receive`).
- Pengelola Riau (akun #1) tidak melihat kampanye Kalteng di panelnya; contract juga menolak (`NotManager`).
- Admin tidak punya tombol atau fungsi untuk menarik dana.
- `npm test` (40 test), `npm run coverage` (100% `JejakDana.sol`), `npm run test:e2e` (22 uji UI).

## 6. Hasil pengecekan otomatis

Dijalankan 2026-12-04 di Windows, Node 22.23.4, Chromium Playwright:

- `npm run check:local`: semua pemeriksaan data seed lulus, termasuk invariant saldo.
- `npm run test:e2e`: 22 lulus. Mencakup mode publik tanpa wallet, angka sesuai seed, hash tx terisi, verifikasi bukti cocok/tidak cocok/dari link, kampanye ditutup, kampanye tidak ada, halaman penerima, lacak donasi (valid, tidak valid, kosong), tentang, penjaga panel, tanpa overflow di lebar 375px, menu HP (buka, Escape), keyboard (skip link, Tab/Enter, buka verifikasi), alur admin → donatur → pengelola → penerima → publik, transaksi ditolak di wallet, dan custom error contract yang diterjemahkan. Tidak ada error console di semua uji.
- Belum diuji otomatis: MetaMask asli (ekstensi). Uji manual dengan langkah di atas.
