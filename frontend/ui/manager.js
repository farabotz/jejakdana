// Panel pengelola: wajib masuk dengan akun pengelola (email + password). Kampanye yang dikelola dibaca dari contract
// berdasarkan wallet yang tertaut ke akun. Penyaluran dana tetap ditandatangani wallet itu di MetaMask.
// Foto lokasi bisa diunggah tanpa MetaMask, hanya untuk kampanye milik pengelola ini.
import { ethers } from "ethers";
import { loadRecipients, loadCampaignDisbursements, loadCampaigns } from "../data.js";
import { html, mount, fmtEth, fmtDay, roleLabel, hashFile, hashUrl, emptyState, confirmBadge } from "./components.js";
import { parseEthInput } from "./campaign.js";
import { gate, runTx, fail } from "./gate.js";
import { requireSession, panelHead, bindLogout } from "./panel.js";
import { photoPanel, bindPhotoPanel } from "./photos.js";
import { sameAddress } from "../session.js";

export async function render(ctx) {
  const me = await requireSession(ctx, "pengelola", "Panel pengelola");
  if (!me) return;
  const [campaigns, allRecipients] = await Promise.all([loadCampaigns(), loadRecipients()]);
  if (!ctx.isCurrent()) return;
  const managed = campaigns.filter((c) => sameAddress(c.manager, me.wallet));
  const recipients = allRecipients.filter((r) => r.verified);

  mount(
    ctx.main,
    html`
      ${panelHead(me, "Panel pengelola", "Salurkan dana kampanye ke penerima terverifikasi dan unggah foto lokasi. Setiap penyaluran wajib punya tujuan, link bukti, dan hash file bukti.")}

      <div class="panel-grid">
        <section class="panel" aria-labelledby="managed-title">
          <h2 id="managed-title">Kampanye yang Anda kelola</h2>
          ${managed.length
            ? html`<ul class="plain-list managed-list">
                ${managed.map(
                  (c) => html`<li>
                    <a href="#/kampanye/${c.id}">${c.title}</a>
                    <span class="cell-sub">Sisa <strong class="num">${fmtEth(c.totalDonated - c.totalDisbursed)}</strong> dari ${fmtEth(c.totalDonated)} · ${c.open ? "menerima donasi" : "donasi ditutup"}</span>
                  </li>`
                )}
              </ul>`
            : emptyState("Belum ada kampanye", `Wallet ${me.wallet} belum ditunjuk sebagai pengelola kampanye mana pun. Minta admin menunjuk wallet ini di Panel admin.`)}
          <div id="recent"></div>
        </section>
        ${photoPanel(managed)}
      </div>
      <div id="onchain-zone" class="onchain-zone"></div>
    `
  );
  bindLogout(ctx);
  bindPhotoPanel(ctx);
  if (managed.length) showRecent(ctx, managed);
  if (!managed.length) return;

  const zone = ctx.main.querySelector("#onchain-zone");
  const ok = gate(ctx, {
    title: "Salurkan dana",
    target: zone,
    allowed: sameAddress(ctx.wallet.account, me.wallet),
    needText: `Penyaluran dana ditandatangani di MetaMask dengan wallet tertaut akun ini: ${me.wallet}.`,
  });
  if (!ok) return;

  mount(
    zone,
    html`<section class="panel" aria-labelledby="disburse-title">
      <h2 id="disburse-title">Salurkan dana</h2>
      ${recipients.length === 0
        ? emptyState("Belum ada penerima terverifikasi", "Minta admin mendaftarkan penerima terlebih dulu. Dana hanya bisa dikirim ke penerima terverifikasi.")
        : disburseForm(managed, recipients)}
    </section>`
  );
  if (recipients.length) bindForm(ctx, managed);
}

function disburseForm(managed, recipients) {
  return html`<form class="form" id="disburse-form" novalidate>
    <div class="field">
      <label for="d-campaign">Kampanye</label>
      <select id="d-campaign" name="campaign">
        ${managed.map((c) => html`<option value="${c.id}">${c.title} (sisa ${fmtEth(c.totalDonated - c.totalDisbursed)})</option>`)}
      </select>
    </div>
    <div class="field">
      <label for="d-recipient">Penerima terverifikasi</label>
      <select id="d-recipient" name="recipient">
        ${recipients.map((r) => html`<option value="${r.address}">${r.name} · ${roleLabel(r.role)} · ${r.region}</option>`)}
      </select>
    </div>
    <div class="field">
      <label for="d-amount">Nominal (ETH)</label>
      <input id="d-amount" name="amount" inputmode="decimal" autocomplete="off" placeholder="contoh: 0,5" aria-describedby="d-available">
      <span class="hint" id="d-available"></span>
    </div>
    <div class="field">
      <label for="d-purpose">Tujuan penyaluran</label>
      <textarea id="d-purpose" name="purpose" rows="2" placeholder="Contoh: 200 paket masker N95 dan obat ISPA"></textarea>
    </div>
    <div class="field">
      <label for="d-proof">Link file bukti (nota, foto, berita acara)</label>
      <input id="d-proof" name="proof" placeholder="https://drive.google.com/… atau ipfs://…" autocomplete="off">
    </div>
    <div class="field">
      <label for="d-file">File bukti (dihitung hash-nya di browser, tidak diunggah)</label>
      <input id="d-file" name="file" type="file">
      <button class="btn btn-quiet" type="button" id="d-hash-link">Atau hitung hash dari link di atas</button>
      <output class="hint mono hash-out" id="d-hash" for="d-file">Hash bukti belum dihitung.</output>
    </div>
    <button class="btn btn-forest" type="submit">Salurkan dana</button>
    <p class="form-status" aria-live="polite"></p>
  </form>`;
}

function bindForm(ctx, managed) {
  const form = ctx.main.querySelector("#disburse-form");
  const el = form.elements;
  const status = form.querySelector(".form-status");
  const hashOut = form.querySelector("#d-hash");
  const availableOut = form.querySelector("#d-available");
  let proofHash = null;

  const selected = () => managed.find((c) => c.id === Number(el.campaign.value));
  const updateAvailable = () => {
    const c = selected();
    availableOut.textContent = `Sisa dana kampanye ini: ${fmtEth(c.totalDonated - c.totalDisbursed, { maxDecimals: 6 })}`;
  };
  updateAvailable();
  el.campaign.addEventListener("change", updateAvailable);

  const setHash = (h, source) => {
    proofHash = h;
    hashOut.textContent = h ? `keccak256 (${source}): ${h}` : "Hash bukti belum dihitung.";
  };
  el.file.addEventListener("change", async () => {
    const f = el.file.files?.[0];
    setHash(f ? await hashFile(f) : null, f?.name);
  });
  form.querySelector("#d-hash-link").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    hashOut.textContent = "Mengunduh file dari link…";
    try {
      setHash(await hashUrl(el.proof.value.trim()), "dari link");
    } catch (err) {
      setHash(null);
      hashOut.textContent = `Gagal mengunduh dari link (${err.message}). Pilih file bukti dari komputer.`;
    } finally {
      btn.disabled = false;
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const c = selected();
    const available = c.totalDonated - c.totalDisbursed;
    const amount = parseEthInput(el.amount.value);
    const purpose = el.purpose.value.trim();
    const proof = el.proof.value.trim();
    if (!amount) return fail(status, "Isi nominal lebih dari 0.", el.amount);
    if (amount > available) return fail(status, `Nominal melebihi sisa dana (${fmtEth(available, { maxDecimals: 6 })}).`, el.amount);
    if (!purpose) return fail(status, "Tujuan penyaluran wajib diisi.", el.purpose);
    if (!proof) return fail(status, "Link file bukti wajib diisi.", el.proof);
    if (!proofHash || proofHash === ethers.ZeroHash) return fail(status, "Pilih file bukti agar hash-nya bisa dihitung.", el.file);

    const recipient = el.recipient.value;
    const done = await runTx(
      form.querySelector("button[type=submit]"),
      status,
      (contract) => contract.disburse(c.id, recipient, amount, purpose, proof, proofHash),
      `${fmtEth(amount)} disalurkan. Penerima bisa mengonfirmasi dari Panel penerima.`
    );
    if (done) {
      await ctx.refreshRoles();
      ctx.rerender();
    }
  });
}

async function showRecent(ctx, managed) {
  const box = ctx.main.querySelector("#recent");
  try {
    const lists = await Promise.all(managed.map((c) => loadCampaignDisbursements(c.id)));
    if (!ctx.isCurrent()) return;
    const items = lists.flat().sort((a, b) => b.id - a.id).slice(0, 6);
    mount(
      box,
      html`<h3>Penyaluran terakhir Anda</h3>
        ${items.length === 0
          ? html`<p class="muted">Belum ada penyaluran dari kampanye yang Anda kelola.</p>`
          : html`<ul class="plain-list">${items.map(
              (d) => html`<li><span class="num">${fmtEth(d.amount)}</span> · ${d.purpose}
                <span class="cell-sub">${fmtDay(d.timestamp)} ${confirmBadge(d)}</span></li>`
            )}</ul>`}`
    );
  } catch {
    mount(box, html`<p class="muted">Riwayat penyaluran tidak bisa dimuat.</p>`);
  }
}
