// Beranda: ringkasan dana, daftar kampanye bencana, dan penyaluran terbaru.
import { loadCampaigns, loadCampaignDisbursements, loadRecipients } from "../data.js";
import { html, mount, fmtEth, pct, fmtDay, emptyState, campaignStatus, disasterTag, confirmBadge, disburseBar, roleLabel } from "./components.js";

export async function render(ctx) {
  const campaigns = await loadCampaigns();
  const [disbLists, recipients] = await Promise.all([
    Promise.all(campaigns.map((c) => loadCampaignDisbursements(c.id))),
    loadRecipients(),
  ]);
  if (!ctx.isCurrent()) return;

  const disbursements = disbLists.flat().sort((a, b) => b.id - a.id);
  const recipientBy = new Map(recipients.map((r) => [r.address, r]));
  const totalDonated = campaigns.reduce((a, c) => a + c.totalDonated, 0n);
  const totalDisbursed = campaigns.reduce((a, c) => a + c.totalDisbursed, 0n);
  const verified = recipients.filter((r) => r.verified).length;
  const confirmed = disbursements.filter((d) => d.confirmed).length;

  mount(
    ctx.main,
    html`
      <section class="intro">
        <h1>Jejak donasi bencana, dari donatur sampai ke tangan penerima.</h1>
        <p class="lede">Setiap donasi, penyaluran, dan konfirmasi penerima tercatat di blockchain Ethereum.
          Siapa pun bisa memeriksanya di sini, tanpa login dan tanpa wallet.</p>
        <ol class="trail" aria-label="Alur dana di JejakDana">
          <li>Donatur</li>
          <li>Kampanye</li>
          <li>Penerima terverifikasi</li>
          <li>Bukti penyaluran</li>
          <li>Konfirmasi penerima</li>
        </ol>
      </section>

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
        <div class="figure figure-small">
          <span class="figure-label">Penerima terverifikasi</span>
          <span class="figure-value num" data-testid="verified-count">${verified}</span>
        </div>
        <div class="figure figure-small">
          <span class="figure-label">Penyaluran dikonfirmasi</span>
          <span class="figure-value num" data-testid="confirmed-count">${confirmed} <small>dari ${disbursements.length}</small></span>
        </div>
      </section>

      <div class="home-grid">
        <section aria-labelledby="campaigns-title">
          <h2 id="campaigns-title">Kampanye bencana</h2>
          ${campaigns.length === 0
            ? emptyState("Belum ada kampanye", "Kampanye dibuat oleh admin lewat Panel admin. Setelah dibuat, kampanye langsung tampil di sini.")
            : html`<ul class="campaign-list">
                ${campaigns.map((c) => campaignRow(c))}
              </ul>`}
        </section>

        <aside class="latest" aria-labelledby="latest-title">
          <h2 id="latest-title">Penyaluran terbaru</h2>
          ${disbursements.length === 0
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
              </ol>`}
        </aside>
      </div>
    `
  );
}

function campaignRow(c) {
  const available = c.totalDonated - c.totalDisbursed;
  return html`<li class="campaign-row" data-testid="campaign-row">
    <div class="campaign-head">
      ${disasterTag(c)}
      <h3><a href="#/kampanye/${c.id}">${c.title}</a></h3>
      <p class="muted">${c.region} · dibuat ${fmtDay(c.createdAt)}</p>
      ${campaignStatus(c)}
    </div>
    <dl class="campaign-figs">
      <div><dt>Terkumpul</dt><dd class="num">${fmtEth(c.totalDonated)}</dd></div>
      <div><dt>Tersalurkan</dt><dd class="num">${fmtEth(c.totalDisbursed)}</dd></div>
      <div><dt>Sisa</dt><dd class="num">${fmtEth(available)}</dd></div>
    </dl>
    <div class="campaign-progress">
      ${disburseBar(c)}
      <span class="muted">${pct(c.totalDisbursed, c.totalDonated)}% tersalurkan · ${c.donorCount} donatur</span>
    </div>
  </li>`;
}
