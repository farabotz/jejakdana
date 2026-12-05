// Halaman awal: membaca angka ringkasan dan daftar kampanye langsung dari contract (read-only, tanpa wallet).
// Bila blockchain tidak bisa dihubungi, bagian ini jujur menampilkan keadaannya dan sisa halaman tetap terbaca.
import { initChain, getConfig, addressUrl, provider, explainError } from "./chain.js";
import { loadCampaigns, loadRecipients } from "./data.js";
import { fmtEth, pct } from "./ui/components.js";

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

function renderCampaigns(campaigns) {
  const list = $("#campaign-list");
  list.textContent = "";
  if (campaigns.length === 0) {
    list.append(el("p", "lp-empty", "Belum ada kampanye. Kampanye dibuat oleh admin dan langsung tampil di sini."));
    return;
  }
  for (const c of campaigns) {
    const row = el("article", "lp-campaign");

    const head = el("div");
    head.append(el("h3", null, c.title), el("p", "lp-campaign-region", `${c.region}${c.open ? "" : " · donasi ditutup"}`));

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

    const link = el("a", "btn btn-quiet", "Buka kampanye");
    link.href = `app.html#/kampanye/${c.id}`;
    link.setAttribute("aria-label", `Buka kampanye ${c.title}`);

    row.append(head, money, link);
    list.append(row);
  }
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

  try {
    const code = await provider().getCode(CONFIG.address);
    if (code === "0x") throw new Error(`Tidak ada contract di ${CONFIG.address} pada ${CONFIG.networkLabel}.`);
    const [campaigns, recipients] = await Promise.all([loadCampaigns(), loadRecipients()]);
    const donated = campaigns.reduce((a, c) => a + c.totalDonated, 0n);
    const disbursed = campaigns.reduce((a, c) => a + c.totalDisbursed, 0n);
    setLive("donated", fmtEth(donated));
    setLive("disbursed", fmtEth(disbursed));
    setLive("campaigns", String(campaigns.length));
    setLive("recipients", String(recipients.filter((r) => r.verified).length));
    status.textContent = `Dibaca langsung dari ${CONFIG.networkLabel}.`;
    renderCampaigns(campaigns);
  } catch (err) {
    status.textContent = `Blockchain belum bisa dihubungi: ${explainError(err)}`;
    const list = $("#campaign-list");
    list.textContent = "";
    const p = el("p", "lp-empty", "Daftar kampanye belum bisa dimuat. ");
    const a = el("a", null, "Coba buka aplikasinya langsung");
    a.href = "app.html#/";
    p.append(a, ".");
    list.append(p);
  }
}

main();
