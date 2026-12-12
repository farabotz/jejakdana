// Detail kampanye: statistik, diagram aliran, form donasi, timeline penyaluran, verifikasi bukti, tabel donasi.
import { ethers } from "ethers";
import { renderGallery } from "./photos.js";
import { sendTx, explainError } from "../chain.js";
import {
  loadCampaign,
  loadDonations,
  loadCampaignDisbursements,
  recipientMap,
  loadMetadata,
  donationTxHashes,
  disbursementTxHashes,
} from "../data.js";
import { disasterTag,
  html,
  mount,
  fmtEth,
  fmtDate,
  fmtDay,
  pct,
  addr,
  txLink,
  safeUrl,
  shortHash,
  hashFile,
  hashUrl,
  roleLabel,
  emptyState,
  errorState,
  campaignStatus,
  confirmBadge,
  flowDiagram,
  toast,
} from "./components.js";

const MAX_MESSAGE_BYTES = 140;
const byteLength = (s) => new TextEncoder().encode(s).length;

export async function render(ctx) {
  const id = Number(ctx.params[0]);
  const campaign = await loadCampaign(id);
  if (!ctx.isCurrent()) return;
  if (!campaign) {
    mount(
      ctx.main,
      html`<h1>Kampanye #${id} tidak ditemukan</h1>
        ${errorState("Kampanye ini tidak ada di contract", "Periksa kembali nomor kampanye, atau buka daftar kampanye di beranda.", { retry: false })}
        <p><a href="#/">Lihat semua kampanye</a></p>`
    );
    return;
  }

  const [donations, disbursements, meta] = await Promise.all([
    loadDonations(id),
    loadCampaignDisbursements(id),
    loadMetadata(campaign),
  ]);
  const recipients = await recipientMap(disbursements.map((d) => d.recipient));
  if (!ctx.isCurrent()) return;

  const available = campaign.totalDonated - campaign.totalDisbursed;

  // Agregasi penyaluran per penerima untuk diagram aliran.
  const perRecipient = new Map();
  for (const d of disbursements) perRecipient.set(d.recipient, (perRecipient.get(d.recipient) || 0n) + d.amount);
  const flows = [...perRecipient.entries()].map(([a, amount]) => {
    const r = recipients.get(a);
    return { label: r ? `${r.name} (${roleLabel(r.role)})` : a, amount };
  });

  mount(
    ctx.main,
    html`
      <p class="crumb"><a href="#/">Semua kampanye</a></p>
      <header class="page-head">
        ${disasterTag(campaign)}
        <h1>${campaign.title}</h1>
        <p class="muted">${campaign.region} · dibuat ${fmtDay(campaign.createdAt)} · pengelola ${addr(campaign.manager)}</p>
        <div class="campaign-actions">
          ${campaignStatus(campaign)}
          ${campaign.open ? html`<button type="button" class="btn btn-ember" data-jump-donate aria-controls="donate-form">Donasi ke kampanye ini</button>` : ""}
        </div>
      </header>

      ${meta?.description
        ? html`<section class="meta-block">
            <p>${meta.description}</p>
            ${meta.needs.length ? html`<p class="muted">Kebutuhan: ${meta.needs.join(", ")}</p>` : ""}
            <p class="meta-hash">
              ${meta.hashStatus === "match"
                ? html`<span class="badge badge-ok">Deskripsi cocok dengan hash on-chain</span>`
                : meta.hashStatus === "mismatch"
                  ? html`<span class="badge badge-bad">Deskripsi berubah sejak dicatat on-chain</span>`
                  : html`<span class="muted">Deskripsi tidak punya hash on-chain.</span>`}
            </p>
          </section>`
        : ""}

      <section class="gallery-block" aria-labelledby="photos-heading">
        <h2 id="photos-heading">Foto lokasi</h2>
        <div id="photo-gallery"></div>
      </section>

      <dl class="stat-row" aria-label="Statistik kampanye">
        <div class="stat stat-in"><dt>Terkumpul</dt><dd class="num" data-testid="stat-donated">${fmtEth(campaign.totalDonated)}</dd></div>
        <div class="stat stat-out"><dt>Tersalurkan</dt><dd class="num" data-testid="stat-disbursed">${fmtEth(campaign.totalDisbursed)}</dd></div>
        <div class="stat"><dt>Sisa di contract</dt><dd class="num" data-testid="stat-available">${fmtEth(available)}</dd></div>
        <div class="stat"><dt>Donatur unik</dt><dd class="num" data-testid="stat-donors">${campaign.donorCount}</dd></div>
      </dl>

      <div class="detail-grid">
        <section aria-labelledby="flow-heading">
          <h2 id="flow-heading">Aliran dana</h2>
          <p class="muted">Lebar pita sebanding dengan nominal. Angka di kanan merujuk ke daftar di bawah diagram.</p>
          ${flowDiagram({ donorCount: campaign.donorCount, totalDonated: campaign.totalDonated, available, flows })}
        </section>

        <section class="donate-box" aria-labelledby="donate-heading">
          <h2 id="donate-heading">Donasi</h2>
          ${campaign.open ? donateForm(campaign) : html`<p>Kampanye ini sudah tidak menerima donasi baru. Sisa dana
              <strong class="num">${fmtEth(available)}</strong> tetap disalurkan ke penerima terverifikasi.</p>`}
        </section>
      </div>

      <section aria-labelledby="timeline-heading">
        <h2 id="timeline-heading">Riwayat penyaluran</h2>
        ${disbursements.length === 0
          ? emptyState(
              "Belum ada penyaluran dari kampanye ini",
              "Pengelola kampanye menyalurkan dana ke penerima terverifikasi lewat Panel pengelola. Setiap penyaluran wajib disertai tujuan dan bukti."
            )
          : html`<ol class="timeline" data-testid="timeline">
              ${[...disbursements].reverse().map((d) => timelineItem(d, recipients.get(d.recipient)))}
            </ol>`}
      </section>

      <section aria-labelledby="donations-heading">
        <h2 id="donations-heading">Donasi masuk <span class="muted num">(${donations.length})</span></h2>
        ${donations.length === 0
          ? emptyState("Belum ada donasi", campaign.open ? "Jadilah donatur pertama lewat form di atas." : null)
          : donationsTable([...donations].reverse())}
      </section>
    `
  );

  bindDonate(ctx, campaign);
  ctx.main.querySelector("[data-jump-donate]")?.addEventListener("click", () => focusDonation(ctx.main));
  renderGallery(ctx.main.querySelector("#photo-gallery"), campaign.id, ctx.isCurrent);
  bindVerify(ctx, disbursements);
  fillTxLinks(ctx, id, donations, disbursements);
}

// ------------------------------------------------------------------

export function focusDonation(root) {
  root.querySelector(".donate-box").scrollIntoView({ block: "start" });
  root.querySelector("#donate-amount").focus({ preventScroll: true });
}

function donateForm(campaign) {
  return html`<form class="form" id="donate-form" novalidate>
    <p class="donate-target"><strong>${campaign.title}</strong><br>Tanpa login. Gunakan ETH uji yang tidak bernilai uang.</p>
    <div class="field">
      <label for="donate-amount">Nominal (ETH)</label>
      <input id="donate-amount" name="amount" inputmode="decimal" autocomplete="off" placeholder="Contoh 0,001" required>
      <div class="quick-amounts" role="group" aria-label="Pilih nominal dalam ETH">
        ${["0,0001", "0,0005", "0,001"].map((v) => html`<button type="button" data-amount="${v}" aria-pressed="false">${v}</button>`)}
      </div>
    </div>
    <div class="field">
      <label for="donate-message">Pesan untuk penyintas (opsional)</label>
      <textarea id="donate-message" name="message" rows="3" aria-describedby="donate-message-count"></textarea>
      <span class="hint" id="donate-message-count">0 / ${MAX_MESSAGE_BYTES} byte</span>
    </div>
    <p class="hint">Pesan akan tersimpan permanen dan bisa dibaca siapa pun. Hindari data pribadi.</p>
    <button class="btn btn-ember" type="submit">Kirim donasi lewat MetaMask</button>
    <p class="form-status" aria-live="polite"></p>
  </form>`;
}

export function parseEthInput(value) {
  const v = String(value || "").trim().replace(",", ".");
  if (!/^\d+(\.\d{1,18})?$/.test(v)) return null;
  const wei = ethers.parseEther(v);
  return wei > 0n ? wei : null;
}

function bindDonate(ctx, campaign) {
  const form = ctx.main.querySelector("#donate-form");
  if (!form) return;
  const msg = form.querySelector("#donate-message");
  const count = form.querySelector("#donate-message-count");
  const status = form.querySelector(".form-status");
  const choices = form.querySelectorAll("[data-amount]");
  form.amount.addEventListener("input", () => {
    for (const b of choices) b.setAttribute("aria-pressed", String(form.amount.value.replace(".", ",") === b.dataset.amount));
  });
  for (const b of choices) b.onclick = () => {
    form.amount.value = b.dataset.amount;
    form.amount.dispatchEvent(new Event("input"));
  };

  msg.addEventListener("input", () => {
    const n = byteLength(msg.value);
    count.textContent = `${n} / ${MAX_MESSAGE_BYTES} byte`;
    count.classList.toggle("over", n > MAX_MESSAGE_BYTES);
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    status.className = "form-status";
    const amount = parseEthInput(form.amount.value);
    if (!amount) {
      status.textContent = "Isi nominal lebih dari 0, misalnya 0,05.";
      status.classList.add("err");
      form.amount.focus();
      return;
    }
    if (byteLength(msg.value) > MAX_MESSAGE_BYTES) {
      status.textContent = `Pesan maksimal ${MAX_MESSAGE_BYTES} byte.`;
      status.classList.add("err");
      msg.focus();
      return;
    }
    const message = msg.value;
    for (const el of form.elements) el.disabled = true;
    status.textContent = "Menunggu MetaMask…";
    try {
      await sendTx((c) => c.donate(campaign.id, message, { value: amount }), {
        onStage: (stage) => {
          status.textContent =
            stage === "wallet" ? "Konfirmasi transaksi di MetaMask…" : stage === "pending" ? "Transaksi terkirim, menunggu masuk blok…" : "Donasi tercatat.";
        },
      });
      toast(`Terima kasih. Donasi ${fmtEth(amount)} tercatat di blockchain.`, "ok");
      if (ctx.isCurrent()) ctx.rerender();
    } catch (err) {
      status.textContent = explainError(err);
      status.classList.add("err");
    } finally {
      for (const el of form.elements) el.disabled = false;
    }
  });
}

// ------------------------------------------------------------------

function timelineItem(d, r) {
  const proof = safeUrl(d.proofURI);
  return html`<li class="trace-item" data-testid="disbursement" data-id="${d.id}">
    <div class="trace-head">
      <div>
        <p class="trace-name">${r?.name || "Penerima"} <span class="muted">· ${roleLabel(r?.role)} · ${r?.region || ""}</span></p>
        <p class="muted">${fmtDate(d.timestamp)} · penyaluran #${d.id} · ke ${addr(d.recipient)}</p>
      </div>
      <p class="trace-amount num">${fmtEth(d.amount)}</p>
    </div>
    <p class="trace-purpose">${d.purpose}</p>
    <p class="trace-proof">
      Bukti: ${proof ? html`<a href="${proof}" target="_blank" rel="noopener">buka file bukti</a>` : html`<span class="muted">link tidak valid (${d.proofURI})</span>`}
      <span class="muted">· hash <span class="mono" title="${d.proofHash}">${shortHash(d.proofHash)}</span></span>
    </p>
    <div class="trace-status">
      ${confirmBadge(d)}
      ${d.confirmed ? html`<span class="muted">${fmtDate(d.confirmedAt)}</span>` : ""}
    </div>
    ${d.confirmed && d.confirmationNote ? html`<blockquote class="trace-note">${d.confirmationNote}</blockquote>` : ""}
    <p class="trace-tx">
      <span data-tx="dis-${d.id}">${txLink(null)}</span>
      ${d.confirmed ? html`<span data-tx="conf-${d.id}">${txLink(null)}</span>` : ""}
    </p>
    <details class="verify">
      <summary>Verifikasi bukti</summary>
      <div class="verify-body">
        <p class="hint">Pilih file bukti di komputer Anda. Browser menghitung keccak256 dari isi file lalu membandingkannya dengan hash on-chain. File tidak diunggah ke mana pun.</p>
        <label class="file-label" for="verify-file-${d.id}">File bukti</label>
        <input type="file" id="verify-file-${d.id}" data-verify-file="${d.id}">
        ${proof ? html`<button class="btn btn-quiet" type="button" data-verify-link="${d.id}">Hitung langsung dari link bukti</button>` : ""}
        <p class="verify-result" aria-live="polite" data-verify-result="${d.id}"></p>
      </div>
    </details>
  </li>`;
}

function showVerifyResult(el, computed, expected, source) {
  const ok = computed.toLowerCase() === expected.toLowerCase();
  el.className = `verify-result ${ok ? "ok" : "bad"}`;
  mount(
    el,
    html`<strong>${ok ? "Cocok ✓" : "Tidak cocok ✗"}</strong>
      ${ok ? `Isi ${source} sama persis dengan bukti yang dicatat on-chain.` : `Isi ${source} berbeda dari bukti yang dicatat on-chain.`}
      <span class="mono verify-hash">dihitung: ${computed}</span>
      <span class="mono verify-hash">on-chain: ${expected}</span>`
  );
}

function bindVerify(ctx, disbursements) {
  const byId = new Map(disbursements.map((d) => [String(d.id), d]));
  ctx.main.addEventListener("change", async (e) => {
    const input = e.target.closest("[data-verify-file]");
    if (!input || !input.files?.[0]) return;
    const d = byId.get(input.dataset.verifyFile);
    const out = ctx.main.querySelector(`[data-verify-result="${d.id}"]`);
    out.className = "verify-result";
    out.textContent = "Menghitung hash…";
    try {
      showVerifyResult(out, await hashFile(input.files[0]), d.proofHash, "file ini");
    } catch {
      out.className = "verify-result bad";
      out.textContent = "File tidak bisa dibaca browser.";
    }
  });
  ctx.main.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-verify-link]");
    if (!btn) return;
    const d = byId.get(btn.dataset.verifyLink);
    const out = ctx.main.querySelector(`[data-verify-result="${d.id}"]`);
    out.className = "verify-result";
    out.textContent = "Mengunduh bukti dan menghitung hash…";
    btn.disabled = true;
    try {
      showVerifyResult(out, await hashUrl(d.proofURI), d.proofHash, "file di link bukti");
    } catch (err) {
      out.className = "verify-result bad";
      out.textContent = `Link bukti tidak bisa diunduh langsung (${err.message}). Unduh file lewat link lalu pilih file di atas.`;
    } finally {
      btn.disabled = false;
    }
  });
}

// ------------------------------------------------------------------

function donationsTable(donations) {
  return html`<div class="table-wrap">
    <table class="table" data-testid="donations-table">
      <thead>
        <tr><th scope="col">Donatur</th><th scope="col" class="r">Nominal</th><th scope="col">Pesan</th><th scope="col">Waktu</th><th scope="col">Transaksi</th></tr>
      </thead>
      <tbody>
        ${donations.map(
          (d) => html`<tr>
            <td data-label="Donatur">${addr(d.donor)}</td>
            <td data-label="Nominal" class="r num">${fmtEth(d.amount)}</td>
            <td data-label="Pesan">${d.message || html`<span class="muted">tanpa pesan</span>`}</td>
            <td data-label="Waktu">${fmtDate(d.timestamp)}</td>
            <td data-label="Transaksi"><span data-tx="don-${d.index}">${txLink(null)}</span></td>
          </tr>`
        )}
      </tbody>
    </table>
  </div>`;
}

async function fillTxLinks(ctx, campaignId, donations, disbursements) {
  const set = (key, hash, text) => {
    const el = ctx.main.querySelector(`[data-tx="${key}"]`);
    if (el) mount(el, hash ? txLink(hash, text) : html`<span class="muted">Tautan transaksi belum tersedia</span>`);
  };
  try {
    const dis = await disbursementTxHashes(disbursements);
    if (!ctx.isCurrent()) return;
    for (const d of disbursements) {
      const h = dis.get(d.id) || {};
      set(`dis-${d.id}`, h.disburseTx, "Tx penyaluran");
      if (d.confirmed) set(`conf-${d.id}`, h.confirmTx, "Tx konfirmasi");
    }
    const don = await donationTxHashes(campaignId, donations);
    if (!ctx.isCurrent()) return;
    for (const d of donations) set(`don-${d.index}`, don.get(d.index), "Lihat tx");
  } catch {
    if (!ctx.isCurrent()) return;
    for (const el of ctx.main.querySelectorAll("[data-tx]")) {
      mount(el, html`<span class="muted">tx tidak bisa dimuat</span>`);
    }
  }
}
