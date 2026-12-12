// Komponen dan utilitas tampilan bersama. Semua teks dari chain di-escape lewat html`...`.
import { ethers } from "ethers";
import { addressUrl, txUrl } from "../chain.js";

// ------------------------------------------------------------------
// Template aman (auto-escape)
// ------------------------------------------------------------------

class Raw {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}
export const raw = (s) => new Raw(s);

export function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderValue(v) {
  if (v === null || v === undefined || v === false) return "";
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(renderValue).join("");
  return esc(v);
}

export function html(strings, ...values) {
  let out = "";
  strings.forEach((str, i) => {
    out += str;
    if (i < values.length) out += renderValue(values[i]);
  });
  return new Raw(out);
}

export function mount(el, tpl) {
  el.innerHTML = tpl instanceof Raw ? tpl.s : esc(tpl);
}

// ------------------------------------------------------------------
// Format angka, waktu, alamat
// ------------------------------------------------------------------

/** Format wei -> "1,25 ETH" (koma desimal Indonesia), dipotong ke `maxDecimals` tanpa float. */
export function fmtEth(wei, { maxDecimals = 6, unit = true } = {}) {
  const [int, fracRaw = ""] = ethers.formatEther(wei ?? 0n).split(".");
  const fracFull = fracRaw.replace(/0+$/, "");
  const frac = fracFull.slice(0, maxDecimals).replace(/0+$/, "");
  const truncated = frac.length < fracFull.length;
  const intFmt = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  if (truncated && int === "0" && !frac && maxDecimals > 0) {
    const limit = "0," + "0".repeat(maxDecimals - 1) + "1";
    return unit ? `< ${limit} ETH` : `< ${limit}`;
  }
  const text = `${truncated ? "≈ " : ""}${intFmt}${frac ? "," + frac : ""}`;
  return unit ? `${text} ETH` : text;
}

/** Persentase a/b dengan satu desimal, dihitung dengan BigInt. */
export function pct(a, b) {
  if (!b) return "0";
  const per1000 = (BigInt(a) * 1000n) / BigInt(b);
  const int = per1000 / 10n;
  const dec = per1000 % 10n;
  return dec === 0n ? `${int}` : `${int},${dec}`;
}

const dateFmt = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" });
const dayFmt = new Intl.DateTimeFormat("id-ID", { dateStyle: "long" });
export const fmtDate = (ts) => (ts ? dateFmt.format(new Date(Number(ts) * 1000)) : "-");
export const fmtDay = (ts) => (ts ? dayFmt.format(new Date(Number(ts) * 1000)) : "-");

export const shortAddr = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "-");
export const shortHash = (h) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "-");

export const ROLE_LABELS = ["Posko", "Relawan", "Vendor", "Penyintas", "Lembaga"];
export const roleLabel = (r) => ROLE_LABELS[Number(r)] ?? "Tidak diketahui";

/** Alamat dengan link Etherscan (jika ada explorer), dalam font monospace. */
export function addr(a, { label } = {}) {
  const url = addressUrl(a);
  const text = label || shortAddr(a);
  return url
    ? html`<a class="mono" href="${url}" target="_blank" rel="noopener" title="${a}">${text}</a>`
    : html`<span class="mono" title="${a}">${text}</span>`;
}

/** Link transaksi. Di jaringan lokal (tanpa explorer) menampilkan hash saja. */
export function txLink(hash, text = "Lihat transaksi") {
  if (!hash) return html`<span class="muted">mencari tx…</span>`;
  const url = txUrl(hash);
  return url
    ? html`<a href="${url}" target="_blank" rel="noopener">${text}</a>`
    : html`<span class="mono" title="${hash}">tx ${shortHash(hash)}</span>`;
}

// ------------------------------------------------------------------
// URL aman untuk link dari chain (cegah javascript: dll.)
// ------------------------------------------------------------------

export function safeUrl(uri) {
  if (!uri) return null;
  const u = String(uri).trim();
  if (u.startsWith("ipfs://")) return `https://ipfs.io/ipfs/${u.slice(7).replace(/^ipfs\//, "")}`;
  if (/^https?:\/\//i.test(u)) return u;
  // Path relatif ke situs ini (misalnya bukti/nota.txt). Tolak skema lain dan path aneh.
  if (/^[a-zA-Z0-9][\w\-./]*$/.test(u) && !u.includes("..") && !/^[a-z][a-z0-9+.-]*:/i.test(u)) return u;
  return null;
}

// ------------------------------------------------------------------
// Hash file bukti (keccak256 dari byte file, dihitung di browser)
// ------------------------------------------------------------------

export async function hashFile(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  return ethers.keccak256(buf);
}

export async function hashUrl(uri) {
  const url = safeUrl(uri);
  if (!url) throw new Error("Link bukti tidak valid.");
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Server bukti menjawab ${res.status}.`);
  return ethers.keccak256(new Uint8Array(await res.arrayBuffer()));
}

// ------------------------------------------------------------------
// State tampilan: loading, kosong, error
// ------------------------------------------------------------------

export const loadingState = (what) => html`<div class="state state-loading" role="status">Memuat ${what}…</div>`;

export const emptyState = (title, body) =>
  html`<div class="state state-empty"><p class="state-title">${title}</p>${body ? html`<p>${body}</p>` : ""}</div>`;

export const errorState = (title, body, { retry = true } = {}) =>
  html`<div class="state state-error" role="alert">
    <p class="state-title">${title}</p>
    ${body ? html`<p>${body}</p>` : ""}
    ${retry ? html`<button class="btn" type="button" data-action="retry">Coba muat ulang</button>` : ""}
  </div>`;

// ------------------------------------------------------------------
// Toast
// ------------------------------------------------------------------

export function toast(message, kind = "info", { timeout = 6000 } = {}) {
  const box = document.getElementById("toasts");
  if (!box) return;
  const el = document.createElement("div");
  el.className = `toast toast-${kind}`;
  el.setAttribute("role", kind === "error" ? "alert" : "status");
  const text = document.createElement("p");
  text.textContent = message;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "toast-close";
  close.setAttribute("aria-label", "Tutup pemberitahuan");
  close.textContent = "×";
  close.addEventListener("click", () => el.remove());
  el.append(text, close);
  box.append(el);
  if (timeout) setTimeout(() => el.remove(), timeout);
}

// ------------------------------------------------------------------
// Status penyaluran
// ------------------------------------------------------------------

export const confirmBadge = (d) =>
  d.confirmed
    ? html`<span class="badge badge-ok">Dikonfirmasi penerima</span>`
    : html`<span class="badge badge-wait">Menunggu konfirmasi</span>`;

// Jenis bencana diturunkan dari judul kampanye on-chain (contract tidak menyimpan jenis secara terpisah).
export const DISASTERS = [
  { key: "karhutla", label: "Karhutla", re: /karhutla|kebakaran hutan/i },
  { key: "gempa", label: "Gempa bumi", re: /gempa/i },
  { key: "tsunami", label: "Tsunami", re: /tsunami/i },
  { key: "longsor", label: "Tanah longsor", re: /longsor/i },
  { key: "banjir", label: "Banjir", re: /banjir/i },
  { key: "erupsi", label: "Erupsi gunung api", re: /erupsi|gunung api/i },
];
export const disasterOf = (title) => DISASTERS.find((d) => d.re.test(title || "")) || { key: "lain", label: "Bencana lain" };
export const disasterTag = (c) => {
  const d = disasterOf(c.title);
  return html`<span class="dz dz-${d.key}">${d.label}</span>`;
};

export const campaignStatus = (c) =>
  c.open
    ? html`<span class="badge badge-open">Menerima donasi</span>`
    : html`<span class="badge badge-closed">Donasi ditutup</span>`;

/** Bar penyaluran dua bagian: tersalurkan (hijau) dan sisa (arsir). */
export function disburseBar(c) {
  const p = c.totalDonated > 0n ? Number((c.totalDisbursed * 1000n) / c.totalDonated) / 10 : 0;
  return html`<div class="trace-bar" role="img" aria-label="${pct(c.totalDisbursed, c.totalDonated)}% dana sudah disalurkan">
    <span class="trace-bar-fill" style="width:${p}%"></span>
  </div>`;
}

// ------------------------------------------------------------------
// Diagram aliran dana (SVG buatan sendiri)
// ------------------------------------------------------------------

/**
 * Donatur -> Kampanye -> tiap penerima, lebar pita sebanding nominal.
 * @param {{ donorCount: bigint, totalDonated: bigint, available: bigint,
 *           flows: { label: string, amount: bigint }[] }} data
 */
export function flowDiagram({ donorCount, totalDonated, available, flows }) {
  if (totalDonated === 0n) return emptyState("Belum ada dana masuk", "Diagram aliran muncul setelah donasi pertama tercatat.");

  const outs = [...flows.map((f, i) => ({ ...f, n: i + 1, kind: "out" }))];
  if (available > 0n) outs.push({ label: "Belum disalurkan (di contract)", amount: available, n: outs.length + 1, kind: "rest" });

  const W = 640;
  const bandMax = 180; // tinggi total pita
  const gap = 10;
  const minH = 3;
  const scale = (v) => Math.max(minH, (Number((v * 10000n) / totalDonated) / 10000) * bandMax);
  const heights = outs.map((o) => scale(o.amount));
  const rightTotal = heights.reduce((a, b) => a + b, 0) + gap * (outs.length - 1);
  const H = Math.max(bandMax, rightTotal) + 40;
  const top = (H - bandMax) / 2;

  const xDonor = 8;
  const xCampL = 250;
  const xCampR = 272;
  const xRecip = 600;
  const nodeW = 22;

  let leftY = top; // posisi keluar dari node kampanye
  let rightY = (H - rightTotal) / 2;
  const paths = [];
  const nodes = [];
  outs.forEach((o, i) => {
    const h = heights[i];
    const sy = leftY + h / 2;
    const ty = rightY + h / 2;
    const c1 = xCampR + (xRecip - xCampR) * 0.45;
    const c2 = xCampR + (xRecip - xCampR) * 0.55;
    paths.push(
      `<path class="flow-band flow-${o.kind}" d="M${xCampR},${sy.toFixed(1)} C${c1},${sy.toFixed(1)} ${c2},${ty.toFixed(1)} ${xRecip},${ty.toFixed(1)}" stroke-width="${h.toFixed(1)}"/>`
    );
    nodes.push(
      `<rect class="flow-node flow-node-${o.kind}" x="${xRecip}" y="${rightY.toFixed(1)}" width="${nodeW}" height="${h.toFixed(1)}"/>` +
        `<text class="flow-num" x="${xRecip + nodeW + 6}" y="${(ty + 4).toFixed(1)}">${o.n}</text>`
    );
    leftY += (Number((o.amount * 10000n) / totalDonated) / 10000) * bandMax;
    rightY += h + gap;
  });

  const inMid = top + bandMax / 2;
  const svg = `
    <svg class="flow-svg" viewBox="0 0 ${W + 20} ${H}" role="img" aria-labelledby="flow-title flow-desc" preserveAspectRatio="xMidYMid meet">
      <title id="flow-title">Diagram aliran dana kampanye</title>
      <desc id="flow-desc">${esc(
        `${donorCount} donatur menyumbang ${fmtEth(totalDonated)}. ` +
          outs.map((o) => `${o.n}. ${o.label}: ${fmtEth(o.amount)}`).join(". ")
      )}</desc>
      <path class="flow-band flow-in" d="M${xDonor + nodeW},${inMid} L${xCampL},${inMid}" stroke-width="${bandMax}"/>
      <rect class="flow-node flow-node-in" x="${xDonor}" y="${top}" width="${nodeW}" height="${bandMax}"/>
      <rect class="flow-node flow-node-camp" x="${xCampL}" y="${top}" width="${xCampR - xCampL}" height="${bandMax}"/>
      ${paths.join("")}
      ${nodes.join("")}
      <text class="flow-label" x="${xDonor + nodeW + 8}" y="${top - 8}">${esc(`${donorCount} donatur`)}</text>
      <text class="flow-label" x="${xCampL}" y="${top - 8}">Kampanye</text>
    </svg>`;

  return html`<figure class="flow">
    ${raw(svg)}
    <figcaption>
      <ol class="flow-legend">
        ${outs.map(
          (o) => html`<li class="flow-legend-${o.kind}">
            <span class="flow-key" aria-hidden="true"></span>
            <span class="flow-legend-label">${o.label}</span>
            <span class="num">${fmtEth(o.amount)}</span>
            <span class="muted num">${pct(o.amount, totalDonated)}%</span>
          </li>`
        )}
      </ol>
    </figcaption>
  </figure>`;
}
