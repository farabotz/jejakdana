// Tentang: cara kerja transparansi, batasan yang jujur, dan alamat contract.
import { getConfig, addressUrl, txUrl } from "../chain.js";
import { html, mount, shortHash } from "./components.js";

export async function render(ctx) {
  const cfg = getConfig();
  const url = addressUrl(cfg.address);
  const deployTx = txUrl(cfg.deployTx);
  const sepolia = cfg.chainId === 11155111;

  mount(
    ctx.main,
    html`
      <header class="page-head">
        <h1>Cara kerja dan batasan</h1>
        <p class="lede">JejakDana mencatat aliran dana donasi bencana (karhutla, gempa bumi, tsunami, tanah longsor, banjir) di blockchain Ethereum, sehingga siapa pun bisa memeriksa
          ke mana dana pergi tanpa harus percaya pada satu pihak.</p>
      </header>

      <section class="prose" aria-labelledby="how">
        <h2 id="how">Lima titik yang tercatat</h2>
        <ol class="steps">
          <li><strong>Donatur</strong> mengirim ETH ke sebuah kampanye. Nominal, alamat wallet, waktu, dan pesan tercatat permanen.</li>
          <li><strong>Kampanye</strong> menyimpan dana di smart contract. Tidak ada target dana, tenggat, atau refund: berapa pun yang masuk tetap disalurkan.
            Kampanye yang ditutup berhenti menerima donasi, tetapi sisa dananya tetap bisa disalurkan.</li>
          <li><strong>Penerima terverifikasi</strong> (posko, relawan, vendor, penyintas, lembaga) didaftarkan admin. Contract menolak mengirim dana ke alamat lain.</li>
          <li><strong>Bukti penyaluran</strong> wajib disertakan pengelola: tujuan, link file bukti, dan keccak256 dari isi file itu.
            Hash yang tersimpan on-chain membuat file bukti tidak bisa diganti diam-diam.</li>
          <li><strong>Konfirmasi penerima</strong> dikirim dari wallet penerima sendiri, lengkap dengan catatan.</li>
        </ol>
        <p>Tidak ada fungsi bagi admin untuk menarik saldo contract. Satu-satunya jalan keluar dana adalah penyaluran oleh pengelola kampanye ke penerima terverifikasi.</p>
      </section>

      <section class="prose" aria-labelledby="limits">
        <h2 id="limits">Yang tidak bisa dibuktikan blockchain</h2>
        <div class="notice">
          <p><strong>Mil terakhir terjadi di luar blockchain.</strong> Blockchain hanya membuktikan dana berpindah ke sebuah alamat wallet.
            Penyerahan barang atau uang dari posko ke penyintas di lapangan tetap terjadi off-chain. Mitigasinya: penerima harus diverifikasi,
            setiap penyaluran wajib punya bukti, dan penerima mengonfirmasi dari wallet-nya sendiri.</p>
        </div>
        <ul>
          <li><strong>Dana dalam satu kampanye tercampur.</strong> Contract tidak bisa melacak "koin milik donatur X" secara persis. Halaman
            <a href="#/lacak">Lacak donasi saya</a> menampilkan estimasi proporsional dan memberi label estimasi.</li>
          <li><strong>Hash membuktikan file tidak berubah, bukan bahwa isinya benar.</strong> Nota palsu yang di-hash tetap tercatat sebagai bukti.
            Karena itu bukti terbuka untuk diperiksa publik, dan verifikasi penerima tetap tanggung jawab admin.</li>
          <li><strong>Data on-chain bersifat permanen dan publik.</strong> Jangan menulis data pribadi sensitif di pesan donasi, tujuan, atau catatan konfirmasi.</li>
          <li>${sepolia
            ? "Aplikasi ini berjalan di Ethereum Sepolia. ETH yang dipakai adalah ETH uji dari faucet dan tidak bernilai uang."
            : "Aplikasi ini sedang terhubung ke jaringan uji lokal Hardhat. Datanya hilang saat node dimatikan."}</li>
        </ul>
      </section>

      <section class="prose" aria-labelledby="check">
        <h2 id="check">Periksa sendiri</h2>
        <dl class="kv">
          <div><dt>Jaringan</dt><dd>${cfg.networkLabel} (chainId ${cfg.chainId})</dd></div>
          <div><dt>Alamat contract</dt><dd class="mono" data-testid="contract-address">${cfg.address}</dd></div>
          <div><dt>Blok deploy</dt><dd class="num">${cfg.deployBlock}</dd></div>
          <div><dt>Transaksi deploy</dt><dd>${deployTx ? html`<a href="${deployTx}" target="_blank" rel="noopener">${shortHash(cfg.deployTx)}</a>` : html`<span class="mono">${shortHash(cfg.deployTx)}</span>`}</dd></div>
        </dl>
        ${url
          ? html`<p><a class="btn btn-forest" href="${url}#code" target="_blank" rel="noopener">Baca source code contract di Etherscan</a></p>`
          : html`<p class="muted">Jaringan lokal tidak punya block explorer. Source code ada di contracts/JejakDana.sol pada repositori proyek.</p>`}
        <p>Halaman ini membaca data langsung dari fungsi view contract lewat RPC publik ${html`<span class="mono">${cfg.rpcUrl}</span>`}, tanpa server backend.</p>
      </section>
    `
  );
}
