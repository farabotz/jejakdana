# Arsitektur JejakDana

JejakDana tidak punya server backend. Smart contract adalah logika sekaligus "database"; frontend statis membacanya langsung lewat RPC.

## Empat lapisan

| Lapisan | Di JejakDana | Keterangan |
|---|---|---|
| **Penyimpanan** | State `JejakDana.sol` di Ethereum (Sepolia / Hardhat lokal); file bukti dan deskripsi kampanye off-chain (Drive/IPFS/situs) | On-chain hanya menyimpan data yang perlu dipercaya: nominal, alamat, tujuan, link, dan **hash** file. File besar tetap off-chain, keasliannya dijaga hash. |
| **Komunikasi** | JSON-RPC: `JsonRpcProvider` (RPC publik, mode baca) dan `BrowserProvider` (MetaMask, mode tulis) | Data utama dibaca lewat fungsi `view`. Event hanya dipakai untuk mencari hash transaksi, per blok persis (nomor blok disimpan di struct), sehingga tidak terkena batas rentang `eth_getLogs`. |
| **Komputasi** | EVM menjalankan `JejakDana.sol`; browser menghitung keccak256 file bukti | Semua aturan (siapa boleh apa, saldo per kampanye, bukti wajib) ditegakkan contract, bukan frontend. Validasi di frontend hanya untuk kenyamanan. |
| **Identitas** | Alamat wallet (pasangan kunci ECDSA) di MetaMask | Peran ditentukan dari alamat: `owner` = admin, `manager` per kampanye, penerima terverifikasi di mapping `recipients`. Tidak ada akun/password. |

## Aktor dan hak akses

| Aktor | Cara dikenali | Boleh | Tidak boleh |
|---|---|---|---|
| Admin | `owner()` (deployer) | `createCampaign`, `setCampaignOpen`, `setCampaignManager`, `registerRecipient`, `revokeRecipient` | Menarik saldo (tidak ada fungsinya), menyalurkan dana (bukan manager), melepas kepemilikan (`renounceOwnership` dimatikan) |
| Pengelola kampanye | `campaign.manager` | `disburse` dari kampanye yang dikelolanya ke penerima terverifikasi | Menyalurkan dari kampanye lain, melebihi sisa dana kampanye, tanpa tujuan/bukti |
| Penerima terverifikasi | `recipients[addr].verified` | Menerima dana, `confirmReceipt` untuk penyaluran ke alamatnya | Mengonfirmasi penyaluran milik orang lain, mengonfirmasi dua kali |
| Donatur | Siapa pun dengan wallet | `donate` ke kampanye yang terbuka, pesan maks 140 byte | Mengirim ETH langsung ke contract (ditolak) |
| Publik | Tanpa wallet | Membaca semua data dan memverifikasi bukti | Menulis apa pun |

Validasi ditegakkan dengan modifier (`onlyOwner`, `campaignExists`, `nonReentrant`) dan pemeriksaan `if (...) revert CustomError(...)`, padanan `require` dengan pesan yang lebih hemat gas dan bisa diterjemahkan frontend.

### Akun panel (off-chain)

| Akun | Cara dibuat | Boleh |
|---|---|---|
| Admin | Halaman masuk admin, tanda tangan wallet pemilik contract (sekali, saat belum ada admin) | Mengelola akun pengelola, mengunggah foto ke semua kampanye. Transaksi admin tetap lewat wallet pemilik contract. |
| Pengelola | Didaftarkan admin (email + wallet), diaktifkan sendiri dengan tanda tangan wallet itu | Mengunggah foto ke kampanye yang `manager`-nya sama dengan wallet tertaut. Penyaluran tetap lewat wallet itu. |
| Donatur dan publik | Tidak perlu akun | Donasi lewat MetaMask, membaca semua data. |

## Data on-chain

```
campaigns[]                      Campaign { title, region, metadataURI, metadataHash, manager,
                                            totalDonated, totalDisbursed, donorCount, createdAt, open }
recipients[address]              Recipient { name, role, region, verified, verifiedAt }
recipientList[]                  semua alamat yang pernah didaftarkan
donations[campaignId][]          Donation { donor, timestamp, blockNumber, amount, message }
donorTotals[campaignId][donor]   total donasi per donatur per kampanye
disbursements[]                  Disbursement { campaignId, recipient, timestamp, blockNumber, amount, purpose,
                                                proofURI, proofHash, confirmed, confirmedAt, confirmedBlock, confirmationNote }
campaignDisbursementIds[id][]    indeks penyaluran per kampanye
recipientDisbursementIds[addr][] indeks penyaluran per penerima
donorCampaigns[donor][]          kampanye yang pernah didonasi
recipientTotalReceived[addr]     total dana yang pernah diterima
```

Tambahan dibanding spesifikasi awal: `blockNumber`/`confirmedBlock` (agar frontend bisa menemukan hash tx tanpa memindai log), indeks per penerima, dan `recipientTotalReceived`. Field `donor`, `timestamp`, `blockNumber` dikemas dalam satu slot storage untuk menghemat gas.

**Invariant akuntansi:** `address(this).balance == Σ (totalDonated − totalDisbursed)` untuk semua kampanye. Diuji pada 60 langkah donasi dan penyaluran acak (PRNG deterministik).

## Alur transaksi end-to-end

```mermaid
sequenceDiagram
    autonumber
    actor Admin
    actor Donatur
    actor Pengelola
    actor Penerima
    actor Publik
    participant C as JejakDana.sol
    participant F as File bukti (off-chain)

    Admin->>C: createCampaign(judul, wilayah, metadata, hash, pengelola)
    Admin->>C: registerRecipient(alamat, nama, peran, wilayah)
    Donatur->>C: donate(campaignId, pesan) + ETH
    C-->>Publik: event DonationReceived
    Pengelola->>F: unggah nota/foto
    Pengelola->>Pengelola: keccak256(isi file) di browser
    Pengelola->>C: disburse(campaignId, penerima, nominal, tujuan, link, hash)
    C->>Penerima: transfer ETH (call, setelah state diperbarui)
    C-->>Publik: event FundsDisbursed
    Penerima->>C: confirmReceipt(disbursementId, catatan)
    C-->>Publik: event ReceiptConfirmed
    Publik->>C: baca getCampaign / getCampaignDisbursements (tanpa wallet)
    Publik->>F: unduh file bukti
    Publik->>Publik: keccak256(file) == proofHash on-chain?
```

## Komponen

```mermaid
flowchart LR
    subgraph Browser
        UI[frontend/ app.html + app.js + ui/*]
        CH[chain.js<br/>provider, signer, error]
        DA[data.js<br/>fungsi view + pencarian tx]
        UI --> DA --> CH
        UI --> CH
    end
    MM[MetaMask] <-- tanda tangan tx --> CH
    CH -- JSON-RPC baca --> RPC[(RPC publik Sepolia<br/>atau Hardhat 127.0.0.1:8545)]
    MM -- kirim tx --> RPC
    RPC --> SC[JejakDana.sol di EVM]
    UI -- fetch + keccak256 --> FB[(File bukti dan metadata<br/>Drive / IPFS / situs)]
    CFG[config.js<br/>alamat, ABI, chainId, deployBlock, rpcUrl, explorerUrl] --> CH
    DEP[scripts/deploy.js] -- menulis --> CFG
```

## Keamanan contract

- **Reentrancy:** `disburse` memakai Checks-Effects-Interactions (saldo kampanye dikurangi sebelum transfer) dan `nonReentrant`. `MaliciousRecipient` yang menjadi pengelola sekaligus penerima mencoba memanggil ulang `disburse` dari `receive()`: panggilan ulang ditolak `ReentrancyGuardReentrantCall`, hanya satu penyaluran yang terjadi.
- **Transfer gagal:** jika penerima menolak ETH, seluruh penyaluran dibatalkan (`TransferFailed`), tidak ada state setengah jadi.
- **Isolasi kampanye:** saldo dihitung per kampanye (`totalDonated − totalDisbursed`), bukan dari saldo contract, sehingga dana kampanye A tidak bisa keluar lewat kampanye B.
- **Tidak ada jalan keluar lain:** tanpa `receive`/`fallback`, tanpa `withdraw`, `renounceOwnership` dimatikan.
- **Frontend:** semua string dari chain di-escape; `proofURI`/`metadataURI` hanya dirender sebagai link bila `http(s)`, `ipfs://`, atau path relatif (mencegah `javascript:`).

## Kaitan dengan materi M12

| Materi M12 | Di JejakDana |
|---|---|
| Alur lokal → testnet | Hardhat Network (`npm run node`, chainId 31337, padanan Ganache) → Sepolia (`deploy:sepolia`) dengan skrip yang sama |
| ABI + alamat contract untuk frontend | `deploy.js` menulis `frontend/config.js` berisi alamat, ABI JSON, chainId, blok deploy, RPC, explorer |
| Event untuk dashboard | `DonationReceived`, `FundsDisbursed`, `ReceiptConfirmed` (parameter penting di-`indexed`) dipakai untuk link transaksi dan bisa difilter per kampanye |
| Modifier/require untuk validasi | `onlyOwner`, `campaignExists`, `nonReentrant`, dan `revert` custom error |
| Verifikasi source code | `verify:sepolia` (hardhat-verify, Etherscan API v2) |
