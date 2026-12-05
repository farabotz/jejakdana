# Perubahan dari Rancangan Tugas 5

Bahan untuk revisi laporan. Rancangan lama: **SocialCrowdfunding**, crowdfunding all-or-nothing dengan target dana, deadline, dan refund. Rancangan baru: **JejakDana**, donasi transparan untuk penyintas karhutla.

> Ringkasan rancangan lama di bawah diambil dari brief proyek, bukan dari dokumen Tugas 5 itu sendiri. Cocokkan nama fungsi dan detailnya dengan laporan Tugas 5 sebelum dipakai.

| Aspek | Tugas 5 (SocialCrowdfunding) | Sekarang (JejakDana) | Alasan |
|---|---|---|---|
| Tema | Crowdfunding umum | Bencana kebakaran hutan dan lahan (karhutla): Riau, Kalimantan Tengah, Sumatera Selatan | Fokus pada satu masalah nyata: donatur bencana tidak tahu dananya sampai ke mana |
| Model dana | All-or-nothing: dana cair hanya jika target tercapai | Tanpa target. Berapa pun yang masuk tetap disalurkan | Dalam bencana, donasi kecil pun dibutuhkan; menahan atau mengembalikan dana karena target tidak tercapai merugikan penyintas |
| Deadline | Ada, menentukan sukses/gagal | Tidak ada. Admin bisa **menutup** penerimaan donasi; sisa dana tetap bisa disalurkan | Kebutuhan pascabencana berlangsung lama; penutupan hanya menghentikan donasi baru |
| Refund / pembatalan | Ada | Tidak ada | Konsekuensi dari tidak adanya target; mencegah dana kembali ditarik setelah dijanjikan untuk penyintas |
| Pencairan dana | Pemilik kampanye menarik seluruh dana ke alamatnya | `disburse()` bertahap oleh **pengelola** ke **penerima terverifikasi** saja | Dana tidak boleh berhenti di satu dompet tanpa jejak; setiap keluar harus punya tujuan |
| Penerima | Pemilik kampanye | Posko, relawan, vendor, penyintas, lembaga yang diverifikasi admin; bisa dicabut, riwayat tetap ada | Mencegah dana dikirim ke alamat sembarang |
| Bukti | Tidak ada | Wajib: tujuan, link bukti, dan keccak256 isi file bukti on-chain | Publik bisa memeriksa bahwa file bukti tidak diganti setelah dicatat |
| Konfirmasi | Tidak ada | Penerima mengonfirmasi dari wallet-nya sendiri, dengan catatan | Menutup lingkaran: pengirim dan penerima sama-sama mencatat |
| Peran | Pemilik kampanye, donatur | Admin, pengelola kampanye, penerima terverifikasi, donatur, publik | Memisahkan yang mengatur (admin), yang menyalurkan (pengelola), dan yang menerima |
| Penarikan admin | (tergantung rancangan) | Tidak ada fungsi penarikan; tidak ada `receive`/`fallback`; `renounceOwnership` dimatikan | Satu-satunya jalan keluar dana adalah penyaluran yang tercatat |
| Pelacakan donatur | Saldo kontribusi untuk refund | **Estimasi proporsional** porsi donatur di setiap penyaluran, diberi label estimasi | Dana dalam satu kampanye tercampur, jadi pelacakan koin per koin tidak mungkin; dinyatakan jujur |
| Akses publik | Perlu wallet | Mode baca tanpa wallet lewat RPC publik | Transparansi harus bisa diperiksa siapa pun |
| Keamanan | Dasar | `ReentrancyGuard`, Checks-Effects-Interactions, custom error, invariant akuntansi teruji, verifikasi source code di Etherscan | Kontrak memegang dana bencana; harus diuji terhadap serangan dan salah hitung |
| Batasan yang diakui | Tidak dibahas | Mil terakhir (posko ke penyintas) tetap off-chain; hash tidak membuktikan isi nota benar | Agar klaim transparansi tidak berlebihan |

## Dampak ke laporan

1. Ganti deskripsi masalah dan solusi: dari "menggalang dana dengan target" menjadi "melacak dana bencana sampai dikonfirmasi penerima".
2. Ganti diagram use case dan sequence: tambah aktor pengelola, penerima terverifikasi, dan publik; hapus alur refund.
3. Ganti spesifikasi fungsi contract dengan tabel di [ARSITEKTUR.md](ARSITEKTUR.md) dan `contracts/JejakDana.sol`.
4. Tambah bagian **Batasan** (mil terakhir dan fungibilitas dana).
5. Tambah hasil pengujian: 40 unit test, coverage 100% untuk `JejakDana.sol`, laporan gas, uji E2E frontend.
