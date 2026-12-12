// Beranda: ringkasan dana, daftar kampanye bencana, dan penyaluran terbaru.
import { loadCampaignDisbursements, loadRecipients } from "../data.js";
import { loadDirectory, snapshotNotice } from "./directory.js";
import { html, mount, fmtEth, pct, fmtDay, emptyState, campaignStatus, disasterTag, disasterOf, confirmBadge, disburseBar, roleLabel } from "./components.js";

let query = "";
let onlyOpen = false;

export async function render(ctx) {
  const { campaigns, saved } = await loadDirectory();
  if (!ctx.isCurrent()) return;

  const totalDonated = campaigns.reduce((a, c) => a + c.totalDonated, 0n);
  const totalDisbursed = campaigns.reduce((a, c) => a + c.totalDisbursed, 0n);

  mount(
    ctx.main,
    html`
      <header class="directory-head">
        <h1 id="campaigns-title">Kampanye bencana</h1>
        <p>Simulasi donasi tanpa login lewat MetaMask. ETH uji tidak bernilai uang.</p>
      </header>

      ${saved ? snapshotNotice(saved) : ""}
      <section class="ledger-strip" aria-label="Ringkasan dana semua kampanye">
        <div class="figure figure-in">
          <span class="figure-label">Donasi masuk</span>
          <span class="figure-value num" data-testid="total-donated">${fmtEth(totalDonated)}</span>
        </div>
        <div class="figure figure-out">
          <span class="figure-label">Sudah disalurkan</span>
          <span class="figure-value num" data-testid="total-disbursed">${fmtEth(totalDisbursed)}</span>
          <span class="figure-note">${pct(totalDisbursed, totalDonated)}% dari donasi masuk</span>
        </div>
        ${saved ? "" : html`<div class="figure figure-small">
          <span class="figure-label">Penerima terverifikasi</span>
          <span class="figure-value num" data-testid="verified-count">…</span>
        </div>
        <div class="figure figure-small">
          <span class="figure-label">Penyaluran dikonfirmasi</span>
          <span class="figure-value num" data-testid="confirmed-count">…</span>
        </div>`}
      </section>

      <div class="home-grid">
        <section aria-labelledby="campaigns-title">
          ${campaigns.length === 0
            ? emptyState("Belum ada kampanye", "Kampanye dibuat oleh admin lewat Panel admin. Setelah dibuat, kampanye langsung tampil di sini.")
            : html`<div class="campaign-search" role="search">
                <input type="search" aria-label="Cari kampanye, bencana, atau wilayah" placeholder="Cari bencana atau wilayah" value="${query}">
                ${saved ? "" : html`<label><input type="checkbox" ${onlyOpen ? "checked" : ""}> Hanya yang masih dibuka</label>`}
              </div>
              <div class="result-summary">
                <span role="status" id="result-count"></span>
                <button type="button" class="clear-search" hidden>Hapus filter</button>
              </div>
              <ul class="campaign-list">
                ${campaigns.map((c) => campaignRow(c, saved))}
              </ul>`}
        </section>

        ${saved ? html`<aside class="latest"><h2>Riwayat penyaluran</h2>
          <p>Riwayat dan status kampanye akan muncul saat Sepolia terhubung kembali.</p>
          <a href="index.html#kampanye">Lihat kategori bencana di beranda</a></aside>` : html`<aside class="latest" aria-labelledby="latest-title">
          <h2 id="latest-title">Penyaluran terbaru</h2>
          <div id="latest-data" role="status">Memuat penyaluran…</div>
        </aside>`}
      </div>
    `
  );
  if (campaigns.length) bindSearch(ctx.main, campaigns);
  if (!saved) loadSummary(ctx, campaigns);
}

function bindSearch(root, campaigns) {
  const search = root.querySelector("input[type=search]");
  const open = root.querySelector("input[type=checkbox]");
  const clear = root.querySelector(".clear-search");
  const rows = root.querySelectorAll(".campaign-row");
  const labels = campaigns.map((c) => [c.title, c.region, disasterOf(c.title).label].join(" ").toLowerCase());
  function filter() {
    query = search.value;
    if (open) onlyOpen = open.checked;
    const terms = query.toLowerCase().trim().split(/\s+/);
    let count = 0;
    rows.forEach((row, i) => {
      row.hidden = (open?.checked && !campaigns[i].open) || !terms.every((term) => labels[i].includes(term));
      if (!row.hidden) count++;
    });
    clear.hidden = !query && !open?.checked;
    root.querySelector("#result-count").textContent = count
      ? `${count} dari ${campaigns.length} kampanye`
      : "Tidak ada kampanye yang cocok. Coba wilayah lain atau hapus filter.";
  }
  search.addEventListener("input", filter);
  open?.addEventListener("change", filter);
  clear.addEventListener("click", () => {
    search.value = "";
    if (open) open.checked = false;
    filter();
    search.focus();
  });
  filter();
}

async function loadSummary(ctx, campaigns) {
  const latest = ctx.main.querySelector("#latest-data");
  const verified = ctx.main.querySelector("[data-testid=verified-count]");
  const confirmed = ctx.main.querySelector("[data-testid=confirmed-count]");
  latest.textContent = "Memuat penyaluran…";
  try {
    const [lists, recipients] = await Promise.all([
      Promise.all(campaigns.map((c) => loadCampaignDisbursements(c.id))),
      loadRecipients(),
    ]);
    if (!ctx.isCurrent()) return;
    const disbursements = lists.flat().sort((a, b) => b.id - a.id);
    const recipientBy = new Map(recipients.map((r) => [r.address, r]));
    verified.textContent = recipients.filter((r) => r.verified).length;
    mount(confirmed, html`${disbursements.filter((d) => d.confirmed).length} <small>dari ${disbursements.length}</small>`);
    mount(latest, disbursements.length === 0
      ? emptyState("Belum ada penyaluran", "Penyaluran muncul di sini begitu pengelola kampanye mengirim dana ke penerima terverifikasi.")
      : html`<ol class="latest-list">
          ${disbursements.slice(0, 5).map((d) => {
            const r = recipientBy.get(d.recipient);
            const c = campaigns[Number(d.campaignId)];
            return html`<li>
              <a href="#/kampanye/${c.id}" class="latest-link">
                <span class="latest-name">${r?.name || d.recipient}</span>
                <span class="latest-meta">${roleLabel(r?.role)} · ${c.title}</span>
              </a>
              <span class="latest-amount num">${fmtEth(d.amount)}</span>
              <span class="latest-purpose">${d.purpose}</span>
              <span class="latest-foot">${fmtDay(d.timestamp)} ${confirmBadge(d)}</span>
            </li>`;
          })}
        </ol>`);
  } catch {
    if (!ctx.isCurrent()) return;
    verified.textContent = confirmed.textContent = "–";
    mount(latest, html`<p>Data penerima dan penyaluran belum terbaca.</p>
      <button type="button" class="btn btn-quiet">Coba lagi</button>`);
    latest.querySelector("button").onclick = () => loadSummary(ctx, campaigns);
  }
}

function campaignRow(c, saved) {
  const available = c.totalDonated - c.totalDisbursed;
  return html`<li class="campaign-row" data-testid="campaign-row">
    <div class="campaign-head">
      ${disasterTag(c)}
      <h3>${saved ? c.title : html`<a href="#/kampanye/${c.id}">${c.title}</a>`}</h3>
      <p class="muted">${c.region} · dibuat ${fmtDay(c.createdAt)}</p>
      ${saved || c.open ? "" : campaignStatus(c)}
    </div>
    <dl class="campaign-figs">
      <div><dt>Terkumpul</dt><dd class="num">${fmtEth(c.totalDonated)}</dd></div>
      <div><dt>Tersalurkan</dt><dd class="num">${fmtEth(c.totalDisbursed)}</dd></div>
      <div><dt>Sisa</dt><dd class="num">${fmtEth(available)}</dd></div>
    </dl>
    <div class="campaign-progress">
      ${disburseBar(c)}
      <span class="muted">${pct(c.totalDisbursed, c.totalDonated)}% tersalurkan · ${c.donorCount} donatur</span>
      ${saved ? "" : c.open ? html`<a class="btn btn-ember" href="#/kampanye/${c.id}/donasi" aria-label="Donasi ke ${c.title}">Donasi</a>`
        : html`<a class="btn btn-quiet" href="#/kampanye/${c.id}">Lihat rincian</a>`}
    </div>
  </li>`;
}
