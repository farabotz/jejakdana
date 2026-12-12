// Halaman awal: membaca angka ringkasan dan daftar kampanye langsung dari contract (read-only, tanpa wallet).
// Bila blockchain tidak bisa dihubungi, bagian ini jujur menampilkan keadaannya dan sisa halaman tetap terbaca.
import { initChain, addressUrl, explainError } from "./chain.js";
import { loadRecipients } from "./data.js";
import { loadDirectory, snapshotNotice } from "./ui/directory.js";
import { fmtEth, pct, disasterOf, DISASTERS, mount } from "./ui/components.js";

const $ = (sel) => document.querySelector(sel);
const setLive = (key, text) => {
  const el = document.querySelector(`[data-live="${key}"]`);
  if (el) el.textContent = text;
};
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

// Elemen muncul perlahan saat masuk layar. Hanya bila gerak tidak dikurangi; kalau observer gagal, tidak ada yang disembunyikan.
const motionOk = !matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window;
const revealer = motionOk
  ? new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            en.target.classList.add("in");
            revealer.unobserve(en.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px" }
    )
  : null;
function reveal(selector, delayStep = 70) {
  if (!revealer) return;
  document.querySelectorAll(selector).forEach((node, i) => {
    if (node.classList.contains("reveal")) return;
    node.classList.add("reveal");
    node.style.transitionDelay = `${Math.min(i, 5) * delayStep}ms`;
    revealer.observe(node);
  });
}
reveal(".lp-qa li");
reveal(".lp-rule-list li", 50);
reveal(".lp-limits-grid", 0);

function renderFooter(cfg) {
  const box = $("#footer-contract");
  if (!box) return;
  box.textContent = "";
  box.append(`${cfg.networkLabel} · contract `);
  const url = addressUrl(cfg.address);
  if (url) {
    const a = el("a", null, cfg.address);
    a.href = url;
    a.rel = "noopener";
    box.append(a);
  } else {
    box.append(cfg.address);
  }
}

function renderOnchain(cfg) {
  const list = $("#onchain-links");
  if (!list) return;
  list.textContent = "";
  const rows = [
    ["Contract JejakDana", cfg.address, addressUrl(cfg.address)],
    ["Source code terverifikasi", "tab Code di Etherscan", addressUrl(cfg.address) ? `${addressUrl(cfg.address)}#code` : null],
    ["Transaksi deploy", cfg.deployTx, cfg.explorerUrl && cfg.deployTx ? `${cfg.explorerUrl}/tx/${cfg.deployTx}` : null],
    ["Semua transaksi contract", "donasi, penyaluran, konfirmasi", addressUrl(cfg.address)],
  ];
  for (const [label, value, url] of rows) {
    if (!url) continue;
    const li = el("li");
    const a = el("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener";
    a.append(el("span", "lp-chain-label", label), el("span", "lp-chain-value mono", value));
    li.append(a);
    list.append(li);
  }
  if (!list.children.length) list.append(el("li", "hint", "Jaringan ini tidak punya block explorer."));
}

function renderCampaigns(campaigns, saved) {
  const list = $("#campaign-list");
  list.textContent = "";
  if (campaigns.length === 0) {
    list.append(el("p", "lp-empty", "Belum ada kampanye. Kampanye dibuat oleh admin dan langsung tampil di sini."));
    return;
  }
  for (const c of campaigns) {
    const row = el("article", "lp-campaign");

    const dz = disasterOf(c.title);
    row.dataset.dz = dz.key;
    const head = el("div");
    head.append(el("span", `dz dz-${dz.key}`, dz.label), el("h3", null, c.title), el("p", "lp-campaign-region", `${c.region}${saved || c.open ? "" : " · donasi ditutup"}`));

    const money = el("div", "lp-campaign-money");
    const nums = el("p", "lp-campaign-nums num");
    nums.style.margin = "0";
    const inn = el("span");
    inn.append("Masuk ", el("span", "lp-in", fmtEth(c.totalDonated)));
    const out = el("span");
    out.append("Tersalurkan ", el("span", "lp-out", fmtEth(c.totalDisbursed)));
    nums.append(inn, out);
    const bar = el("div", "lp-bar");
    bar.setAttribute("role", "img");
    bar.setAttribute("aria-label", `${pct(c.totalDisbursed, c.totalDonated)}% dana sudah disalurkan`);
    const fill = el("span");
    fill.style.width = `${c.totalDonated > 0n ? Number((c.totalDisbursed * 1000n) / c.totalDonated) / 10 : 0}%`;
    bar.append(fill);
    money.append(nums, bar);

    const link = el("a", "btn btn-quiet", c.open ? "Lihat dan donasi" : "Lihat rincian");
    link.href = `app.html#/kampanye/${c.id}`;
    link.setAttribute("aria-label", `${link.textContent} · ${c.title}`);

    row.append(head, money);
    if (!saved) row.append(link);
    list.append(row);
  }
  renderFilter(campaigns);
}

// Filter per jenis bencana: tombol dengan aria-pressed, hanya untuk jenis yang benar-benar ada di chain.
function renderFilter(campaigns) {
  const box = $("#campaign-filter");
  if (!box) return;
  box.textContent = "";
  const counts = new Map();
  for (const c of campaigns) {
    const k = disasterOf(c.title).key;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const kinds = [{ key: "semua", label: "Semua" }, ...DISASTERS.filter((d) => counts.has(d.key))];
  if (counts.has("lain")) kinds.push({ key: "lain", label: "Bencana lain" });
  if (kinds.length <= 2) return;
  const buttons = kinds.map((k) => {
    const b = el("button", `lp-chip${k.key === "semua" ? "" : ` dz-${k.key}`}`);
    b.type = "button";
    b.setAttribute("aria-pressed", String(k.key === "semua"));
    b.append(k.label, el("span", "lp-chip-n", String(k.key === "semua" ? campaigns.length : counts.get(k.key))));
    b.addEventListener("click", () => {
      buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      document.querySelectorAll("#campaign-list .lp-campaign").forEach((row) => {
        row.hidden = k.key !== "semua" && row.dataset.dz !== k.key;
      });
      $("#campaign-filter-status").textContent =
        k.key === "semua" ? `Menampilkan semua ${campaigns.length} kampanye.` : `Menampilkan ${counts.get(k.key)} kampanye ${k.label.toLowerCase()}.`;
    });
    return b;
  });
  box.append(...buttons);
}

async function main() {
  const status = $("#live-status");
  let CONFIG;
  try {
    ({ CONFIG } = await import("./config.js"));
  } catch {
    status.textContent = "Konfigurasi contract belum tersedia, jadi angka belum bisa dibaca.";
    $("#campaign-list").textContent = "";
    return;
  }
  initChain(CONFIG);
  renderFooter(CONFIG);
  renderOnchain(CONFIG);
  await readCampaigns(CONFIG);
}

async function readCampaigns(CONFIG) {
  const status = $("#live-status");
  status.textContent = "Membaca dari blockchain…";
  const notice = $("#campaign-notice");
  notice.replaceChildren();
  $("#campaign-filter").replaceChildren();
  $("#campaign-filter-status").textContent = "";
  for (const key of ["donated", "disbursed", "campaigns", "recipients"]) setLive(key, "–");
  $("#campaign-list").textContent = "Memuat kampanye…";
  try {
    const { campaigns, saved } = await loadDirectory();
    renderCampaigns(campaigns, saved);
    if (saved) {
      status.textContent = "Sepolia belum terhubung. Daftar kampanye menampilkan data terakhir yang tersimpan.";
      mount(notice, snapshotNotice(saved));
      notice.querySelector("button").onclick = () => readCampaigns(CONFIG);
      return;
    }
    const donated = campaigns.reduce((a, c) => a + c.totalDonated, 0n);
    const disbursed = campaigns.reduce((a, c) => a + c.totalDisbursed, 0n);
    setLive("donated", fmtEth(donated));
    setLive("disbursed", fmtEth(disbursed));
    setLive("campaigns", String(campaigns.length));
    status.textContent = `Dibaca langsung dari ${CONFIG.networkLabel}.`;
    reveal("#campaign-list .lp-campaign");
    try {
      const recipients = await loadRecipients();
      setLive("recipients", String(recipients.filter((r) => r.verified).length));
    } catch {
      status.textContent = "Data kampanye sudah terbaca. Jumlah penerima belum tersedia.";
    }
  } catch (err) {
    status.textContent = `Blockchain belum bisa dihubungi: ${explainError(err)}`;
    const list = $("#campaign-list");
    list.textContent = "";
    const p = el("p", "lp-empty", "Daftar kampanye belum bisa dimuat. ");
    const retry = el("button", "btn btn-quiet", "Coba lagi");
    retry.type = "button";
    retry.onclick = () => readCampaigns(CONFIG);
    p.append(retry);
    list.append(p);
  }
}

main();
