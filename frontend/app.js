// Titik masuk aplikasi: memuat config, router hash, status wallet, dan navigasi peran.
import {
  initChain,
  getConfig,
  provider,
  connectWallet,
  restoreWallet,
  disconnectWallet,
  onWalletChange,
  walletState,
  isWrongNetwork,
  switchNetwork,
  explainError,
  addressUrl,
} from "./chain.js";
import { loadRoles } from "./data.js";
import { html, mount, errorState, loadingState, toast, shortAddr } from "./ui/components.js";

import * as home from "./ui/home.js";
import * as campaign from "./ui/campaign.js";
import * as recipients from "./ui/recipients.js";
import * as track from "./ui/track.js";
import * as about from "./ui/about.js";
import * as admin from "./ui/admin.js";
import * as manager from "./ui/manager.js";
import * as recipientPanel from "./ui/recipient-panel.js";
import * as loginPage from "./ui/login.js";
import { getSession } from "./session.js";

const routes = [
  { re: /^\/$/, page: home, nav: "/" },
  { re: /^\/kampanye\/(\d+)(?:\/(donasi))?$/, page: campaign, nav: "/" },
  { re: /^\/penerima$/, page: recipients, nav: "/penerima" },
  { re: /^\/lacak(?:\/(0x[0-9a-fA-F]{40}))?$/, page: track, nav: "/lacak" },
  { re: /^\/tentang$/, page: about, nav: "/tentang" },
  { re: /^\/(admin|pengelola)\/masuk$/, page: loginPage, nav: null },
  { re: /^\/admin$/, page: admin, nav: "/admin" },
  { re: /^\/pengelola$/, page: manager, nav: "/pengelola" },
  { re: /^\/penerima-saya$/, page: recipientPanel, nav: "/penerima-saya" },
];

const state = { roles: null, renderId: 0, booted: false };
const main = document.getElementById("main");

// ------------------------------------------------------------------
// Router
// ------------------------------------------------------------------

function currentPath() {
  const h = location.hash.replace(/^#/, "");
  return h.startsWith("/") ? h : "/";
}

async function render({ focus = true } = {}) {
  const id = ++state.renderId;
  const path = currentPath();
  const route = routes.find((r) => r.re.test(path));
  closeMobileNav();
  markActiveNav(route?.nav);

  if (!route) {
    mount(main, html`<h1 tabindex="-1">Halaman tidak ditemukan</h1>
      <p>Alamat <span class="mono">#${path}</span> tidak ada. <a href="#/">Kembali ke daftar kampanye</a>.</p>`);
    return;
  }

  // Container baru per render: listener halaman lama ikut terbuang bersama elemennya.
  const page = document.createElement("div");
  page.className = "page";
  main.replaceChildren(page);

  const ctx = {
    main: page,
    params: path.match(route.re).slice(1),
    roles: state.roles,
    wallet: walletState(),
    isCurrent: () => id === state.renderId,
    rerender: () => render({ focus: false }),
    refreshRoles,
    sessionChanged: () => refreshSessionNav(),
  };
  mount(page, loadingState("halaman"));
  try {
    await route.page.render(ctx);
  } catch (err) {
    if (!ctx.isCurrent()) return;
    console.error(err);
    mount(page, html`<h1>Data tidak bisa dimuat</h1>${errorState("Gagal membaca data dari blockchain", explainError(err))}`);
  }
  if (!ctx.isCurrent()) return;
  if (ctx.params[1] === "donasi" && page.querySelector("#donate-amount")) {
    page.querySelector(".donate-box").scrollIntoView({ block: "start" });
    page.querySelector("#donate-amount").focus({ preventScroll: true });
  } else if (focus) {
    const h1 = main.querySelector("h1");
    if (h1) {
      h1.setAttribute("tabindex", "-1");
      h1.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
  }
}

// Skip link: pindahkan fokus tanpa mengubah hash (hash dipakai router).
document.querySelector(".skip-link").addEventListener("click", (e) => {
  e.preventDefault();
  main.focus();
});

main.addEventListener("click", (e) => {
  if (e.target.closest("[data-action=retry]")) render({ focus: false });
});

// ------------------------------------------------------------------
// Navigasi
// ------------------------------------------------------------------

const navToggle = document.querySelector(".nav-toggle");
const siteNav = document.getElementById("site-nav");

function closeMobileNav() {
  navToggle.setAttribute("aria-expanded", "false");
  siteNav.classList.remove("open");
}
navToggle.addEventListener("click", () => {
  const open = navToggle.getAttribute("aria-expanded") !== "true";
  navToggle.setAttribute("aria-expanded", String(open));
  siteNav.classList.toggle("open", open);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && siteNav.classList.contains("open")) {
    closeMobileNav();
    navToggle.focus();
  }
});

function markActiveNav(nav) {
  for (const a of siteNav.querySelectorAll("a")) {
    if (a.getAttribute("href") === `#${nav}`) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
}

// Panel admin dan pengelola muncul di navigasi berdasarkan akun yang masuk (email + password), bukan wallet.
// Panel penerima tetap berdasarkan wallet, karena penerima mengonfirmasi langsung dari wallet-nya.
async function refreshSessionNav() {
  state.session = await getSession({ force: true });
  renderRoleNav();
}

function renderRoleNav() {
  const ul = document.getElementById("nav-roles");
  const r = state.roles;
  const u = state.session?.user;
  const items = [];
  if (u?.role === "admin") items.push(html`<li><a href="#/admin">Panel admin</a></li>`);
  if (u?.role === "pengelola") items.push(html`<li><a href="#/pengelola">Panel pengelola</a></li>`);
  if (r?.isRecipient) items.push(html`<li><a href="#/penerima-saya">Panel penerima</a></li>`);
  mount(ul, html`${items}`);
  ul.hidden = items.length === 0;
  const path = currentPath();
  markActiveNav(routes.find((x) => x.re.test(path))?.nav);
}

// ------------------------------------------------------------------
// Wallet di header
// ------------------------------------------------------------------

const walletBtn = document.getElementById("wallet-btn");
const netBadge = document.getElementById("net-badge");

function renderWalletArea() {
  const w = walletState();
  const cfg = getConfig();
  netBadge.hidden = false;
  if (w.account && isWrongNetwork()) {
    netBadge.className = "net-badge net-wrong";
    netBadge.textContent = "Jaringan wallet salah";
    walletBtn.textContent = `Pindah ke ${cfg.networkLabel}`;
    walletBtn.dataset.mode = "switch";
  } else if (w.account) {
    netBadge.className = "net-badge";
    netBadge.textContent = cfg.networkLabel;
    walletBtn.textContent = `${shortAddr(w.account)} · Putuskan`;
    walletBtn.setAttribute("aria-label", `Wallet ${w.account} terhubung. Klik untuk memutuskan dari aplikasi.`);
    walletBtn.dataset.mode = "disconnect";
  } else {
    netBadge.className = "net-badge";
    netBadge.textContent = cfg.networkLabel;
    walletBtn.textContent = "Hubungkan MetaMask";
    walletBtn.removeAttribute("aria-label");
    walletBtn.dataset.mode = "connect";
  }
}

walletBtn.addEventListener("click", async () => {
  const mode = walletBtn.dataset.mode;
  walletBtn.disabled = true;
  try {
    if (mode === "connect") {
      await connectWallet();
      if (isWrongNetwork()) await switchNetwork();
    } else if (mode === "switch") {
      await switchNetwork();
    } else {
      disconnectWallet();
      toast("Wallet diputus dari aplikasi. Kembali ke mode publik.", "info");
    }
  } catch (err) {
    toast(explainError(err), "error");
  } finally {
    walletBtn.disabled = false;
  }
});

let lastWalletKey = null;
onWalletChange(async (w) => {
  renderWalletArea();
  const key = `${w.account}|${w.chainId}`;
  if (key === lastWalletKey) return;
  lastWalletKey = key;
  try {
    state.roles = w.account ? await loadRoles(w.account) : null;
  } catch {
    state.roles = null;
  }
  renderRoleNav();
  // Koneksi pertama dari formulir donasi tidak boleh menghapus isian atau status transaksi.
  if (state.booted && !main.querySelector("#donate-form")) render({ focus: false });
});

/** Dipanggil halaman setelah transaksi yang bisa mengubah peran (misalnya admin mendaftarkan penerima). */
async function refreshRoles() {
  const w = walletState();
  state.roles = w.account ? await loadRoles(w.account) : null;
  renderRoleNav();
  return state.roles;
}

// ------------------------------------------------------------------
// Footer
// ------------------------------------------------------------------

function renderFooter() {
  const cfg = getConfig();
  const url = addressUrl(cfg.address);
  mount(
    document.getElementById("footer-info"),
    html`<p>Contract JejakDana di ${cfg.networkLabel}:
        ${url ? html`<a class="mono" href="${url}#code" target="_blank" rel="noopener">${cfg.address}</a>` : html`<span class="mono">${cfg.address}</span>`}</p>
      <p>${cfg.chainId === 11155111 ? "Memakai ETH uji Sepolia, tidak bernilai uang." : "Jaringan uji lokal Hardhat, data hilang saat node dimatikan."}
        <a href="#/tentang">Cara kerja dan batasan</a> · <a href="index.html">Halaman awal</a></p>
      <p>Untuk tim: <a href="#/admin/masuk">Masuk admin</a> · <a href="#/pengelola/masuk">Masuk pengelola</a>. Donasi tidak perlu login.</p>
      <p>Proyek kuliah CTJ483 Pengembangan Aplikasi Blockchain, Kelompok 4, Telkom University Kampus Jakarta.</p>`
  );
}

// ------------------------------------------------------------------
// Boot
// ------------------------------------------------------------------

async function boot() {
  let CONFIG;
  try {
    ({ CONFIG } = await import("./config.js"));
  } catch {
    mount(
      main,
      errorState(
        "Konfigurasi contract belum ada",
        "File config.js belum dibuat. Jalankan npm run deploy:local (atau deploy:sepolia) agar alamat dan ABI contract ditulis otomatis.",
        { retry: false }
      )
    );
    return;
  }

  initChain(CONFIG);
  renderWalletArea();
  renderFooter();

  try {
    // Di Sepolia setiap halaman memuat data sendiri. Login dan panduan tetap bisa dibuka saat RPC sibuk.
    if (CONFIG.chainId !== 11155111 && await provider().getCode(CONFIG.address) === "0x") {
      mount(
        main,
        errorState(
          "Contract tidak ditemukan di jaringan",
          CONFIG.chainId === 31337
            ? "Node Hardhat lokal kemungkinan di-restart sehingga datanya hilang. Jalankan ulang npm run deploy:local lalu npm run seed:local."
            : `Tidak ada contract di ${CONFIG.address} pada ${CONFIG.networkLabel}. Periksa config.js.`
        )
      );
      main.querySelector("[data-action=retry]")?.addEventListener("click", () => location.reload());
      return;
    }
  } catch (err) {
    mount(main, errorState("Jaringan blockchain tidak bisa dihubungi", explainError(err)));
    main.querySelector("[data-action=retry]")?.addEventListener("click", () => location.reload());
    return;
  }

  await restoreWallet();
  refreshSessionNav();
  state.booted = true;
  window.addEventListener("hashchange", () => render());
  await render({ focus: false });
}

boot();
