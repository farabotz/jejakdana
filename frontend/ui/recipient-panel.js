// Panel penerima: daftar penyaluran untuk wallet ini dan tombol konfirmasi penerimaan.
import { loadRecipientDisbursements, loadCampaigns } from "../data.js";
import { html, mount, fmtEth, fmtDate, roleLabel, safeUrl, emptyState, confirmBadge } from "./components.js";
import { gate, runTx } from "./gate.js";

export async function render(ctx) {
  const ok = gate(ctx, {
    title: "Panel penerima",
    allowed: ctx.roles?.isRecipient,
    needText: "Panel ini untuk penerima yang sudah diverifikasi admin. Hubungkan wallet yang didaftarkan sebagai penerima.",
  });
  if (!ok) return;

  const me = ctx.roles.recipient;
  const [items, campaigns] = await Promise.all([loadRecipientDisbursements(ctx.wallet.account), loadCampaigns()]);
  if (!ctx.isCurrent()) return;
  const pending = items.filter((d) => !d.confirmed).length;

  mount(
    ctx.main,
    html`
      <header class="page-head">
        <h1>Panel penerima</h1>
        <p class="lede">${me.name || "Penerima"} · ${roleLabel(me.role)} · ${me.region || "-"}
          ${me.verified ? html`<span class="badge badge-ok">Terverifikasi</span>` : html`<span class="badge badge-bad">Verifikasi dicabut</span>`}</p>
        <p>Konfirmasi setiap penyaluran setelah dana benar-benar Anda terima. Konfirmasi dikirim dari wallet Anda sendiri dan tercatat permanen.</p>
      </header>
      ${items.length === 0
        ? emptyState("Belum ada dana yang disalurkan ke wallet ini", "Penyaluran dari pengelola kampanye akan muncul di sini, lengkap dengan tujuan dan buktinya.")
        : html`<p class="muted">${pending} penyaluran menunggu konfirmasi Anda.</p>
            <ol class="timeline">
              ${[...items].reverse().map((d) => item(d, campaigns[Number(d.campaignId)]))}
            </ol>`}
    `
  );

  ctx.main.addEventListener("submit", async (e) => {
    const form = e.target.closest("[data-confirm-form]");
    if (!form) return;
    e.preventDefault();
    const id = Number(form.dataset.confirmForm);
    const note = form.elements.note.value.trim();
    const ok = await runTx(
      form.querySelector("button"),
      form.querySelector(".form-status"),
      (c) => c.confirmReceipt(id, note),
      "Penerimaan dikonfirmasi. Terima kasih."
    );
    if (ok) ctx.rerender();
  });
}

function item(d, c) {
  const proof = safeUrl(d.proofURI);
  return html`<li class="trace-item" data-testid="my-disbursement">
    <div class="trace-head">
      <div>
        <p class="trace-name"><a href="#/kampanye/${c?.id}">${c?.title || `Kampanye #${d.campaignId}`}</a></p>
        <p class="muted">${fmtDate(d.timestamp)} · penyaluran #${d.id}</p>
      </div>
      <p class="trace-amount num">${fmtEth(d.amount)}</p>
    </div>
    <p class="trace-purpose">${d.purpose}</p>
    <p class="trace-proof">Bukti: ${proof ? html`<a href="${proof}" target="_blank" rel="noopener">buka file bukti</a>` : d.proofURI}</p>
    <div class="trace-status">${confirmBadge(d)} ${d.confirmed ? html`<span class="muted">${fmtDate(d.confirmedAt)}</span>` : ""}</div>
    ${d.confirmed
      ? d.confirmationNote
        ? html`<blockquote class="trace-note">${d.confirmationNote}</blockquote>`
        : ""
      : html`<form class="form" data-confirm-form="${d.id}" novalidate>
          <div class="field">
            <label for="note-${d.id}">Catatan penerimaan (opsional)</label>
            <textarea id="note-${d.id}" name="note" rows="2" placeholder="Contoh: barang diterima lengkap pada pagi hari"></textarea>
          </div>
          <button class="btn btn-forest" type="submit">Konfirmasi dana sudah diterima</button>
          <p class="form-status" aria-live="polite"></p>
        </form>`}
  </li>`;
}
