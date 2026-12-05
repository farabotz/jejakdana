// Panel admin: buat kampanye, buka/tutup, ganti pengelola, daftarkan/cabut penerima.
import { ethers } from "ethers";
import { loadCampaigns, loadRecipients } from "../data.js";
import { html, mount, addr, roleLabel, ROLE_LABELS, hashFile, emptyState, campaignStatus, fmtEth } from "./components.js";
import { gate, runTx, fail } from "./gate.js";

export async function render(ctx) {
  const ok = gate(ctx, {
    title: "Panel admin",
    allowed: ctx.roles?.isAdmin,
    needText: "Panel ini hanya untuk admin (pemilik contract) yang membuat kampanye dan memverifikasi penerima.",
  });
  if (!ok) return;

  const [campaigns, recipients] = await Promise.all([loadCampaigns(), loadRecipients()]);
  if (!ctx.isCurrent()) return;

  mount(
    ctx.main,
    html`
      <header class="page-head">
        <h1>Panel admin</h1>
        <p class="lede">Admin membuat kampanye, menunjuk pengelola, dan memverifikasi penerima. Admin tidak bisa menarik dana dari contract.</p>
      </header>

      <div class="panel-grid">
        <section class="panel" aria-labelledby="new-campaign">
          <h2 id="new-campaign">Buat kampanye</h2>
          <form class="form" id="campaign-form" novalidate>
            <div class="field"><label for="c-title">Judul</label><input id="c-title" name="title" required placeholder="Karhutla Jambi 2026"></div>
            <div class="field"><label for="c-region">Wilayah</label><input id="c-region" name="region" required placeholder="Kabupaten, Provinsi"></div>
            <div class="field">
              <label for="c-manager">Alamat pengelola kampanye</label>
              <input id="c-manager" name="manager" class="mono" required placeholder="0x…" autocomplete="off" spellcheck="false">
            </div>
            <div class="field">
              <label for="c-uri">Link deskripsi (opsional)</label>
              <input id="c-uri" name="uri" placeholder="https://… atau ipfs://…">
            </div>
            <div class="field">
              <label for="c-file">File deskripsi untuk dihitung hash-nya (opsional)</label>
              <input id="c-file" name="file" type="file">
              <span class="hint mono" id="c-hash-out">Tanpa file: hash metadata dikosongkan (0x0).</span>
            </div>
            <button class="btn btn-forest" type="submit">Buat kampanye</button>
            <p class="form-status" aria-live="polite"></p>
          </form>
        </section>

        <section class="panel" aria-labelledby="new-recipient">
          <h2 id="new-recipient">Daftarkan penerima</h2>
          <form class="form" id="recipient-form" novalidate>
            <div class="field">
              <label for="r-address">Alamat wallet penerima</label>
              <input id="r-address" name="address" class="mono" required placeholder="0x…" autocomplete="off" spellcheck="false">
            </div>
            <div class="field"><label for="r-name">Nama</label><input id="r-name" name="name" required placeholder="Posko Desa …"></div>
            <div class="field">
              <label for="r-role">Peran</label>
              <select id="r-role" name="role">${ROLE_LABELS.map((l, i) => html`<option value="${i}">${l}</option>`)}</select>
            </div>
            <div class="field"><label for="r-region">Wilayah</label><input id="r-region" name="region" required placeholder="Kabupaten, Provinsi"></div>
            <button class="btn btn-forest" type="submit">Daftarkan dan verifikasi</button>
            <p class="form-status" aria-live="polite"></p>
            <p class="hint">Alamat yang sudah terdaftar akan diperbarui datanya dan diverifikasi ulang.</p>
          </form>
        </section>
      </div>

      <section aria-labelledby="campaign-admin">
        <h2 id="campaign-admin">Kampanye</h2>
        ${campaigns.length === 0
          ? emptyState("Belum ada kampanye", "Buat kampanye pertama lewat form di atas.")
          : html`<ul class="admin-list">${campaigns.map((c) => campaignAdminRow(c))}</ul>`}
      </section>

      <section aria-labelledby="recipient-admin">
        <h2 id="recipient-admin">Penerima</h2>
        ${recipients.length === 0
          ? emptyState("Belum ada penerima", "Daftarkan penerima lewat form di atas.")
          : html`<ul class="admin-list">${recipients.map((r) => recipientAdminRow(r))}</ul>`}
      </section>
    `
  );

  bindCampaignForm(ctx);
  bindRecipientForm(ctx);
  bindRowActions(ctx);
}

function campaignAdminRow(c) {
  return html`<li class="admin-row">
    <div class="admin-row-main">
      <p class="cell-title"><a href="#/kampanye/${c.id}">#${c.id} ${c.title}</a></p>
      <p class="cell-sub">${c.region} · sisa ${fmtEth(c.totalDonated - c.totalDisbursed)} · pengelola ${addr(c.manager)}</p>
      ${campaignStatus(c)}
    </div>
    <div class="admin-row-actions">
      <button class="btn btn-quiet" type="button" data-toggle-open="${c.id}" data-open="${c.open ? "1" : "0"}">
        ${c.open ? "Tutup penerimaan donasi" : "Buka kembali donasi"}
      </button>
      <form class="form form-inline form-compact" data-manager-form="${c.id}" novalidate>
        <div class="field">
          <label for="m-${c.id}">Pengelola baru</label>
          <input id="m-${c.id}" name="manager" class="mono" placeholder="0x…" autocomplete="off" spellcheck="false">
        </div>
        <button class="btn btn-quiet" type="submit">Ganti pengelola</button>
      </form>
      <p class="form-status" aria-live="polite" data-row-status="c${c.id}"></p>
    </div>
  </li>`;
}

function recipientAdminRow(r) {
  return html`<li class="admin-row">
    <div class="admin-row-main">
      <p class="cell-title">${r.name}</p>
      <p class="cell-sub">${roleLabel(r.role)} · ${r.region} · ${addr(r.address)}</p>
      ${r.verified ? html`<span class="badge badge-ok">Terverifikasi</span>` : html`<span class="badge badge-bad">Verifikasi dicabut</span>`}
    </div>
    <div class="admin-row-actions">
      ${r.verified
        ? html`<button class="btn btn-danger" type="button" data-revoke="${r.address}">Cabut verifikasi</button>`
        : html`<span class="hint">Daftarkan ulang lewat form di atas untuk memverifikasi lagi.</span>`}
      <p class="form-status" aria-live="polite" data-row-status="${r.address}"></p>
    </div>
  </li>`;
}

function bindCampaignForm(ctx) {
  const form = ctx.main.querySelector("#campaign-form");
  const status = form.querySelector(".form-status");
  const out = form.querySelector("#c-hash-out");
  let metaHash = ethers.ZeroHash;

  form.elements.file.addEventListener("change", async () => {
    const f = form.elements.file.files?.[0];
    metaHash = f ? await hashFile(f) : ethers.ZeroHash;
    out.textContent = f ? `keccak256: ${metaHash}` : "Tanpa file: hash metadata dikosongkan (0x0).";
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = form.elements.title.value.trim();
    const region = form.elements.region.value.trim();
    const manager = form.elements.manager.value.trim();
    if (!title) return fail(status, "Judul wajib diisi.", form.elements.title);
    if (!region) return fail(status, "Wilayah wajib diisi.", form.elements.region);
    if (!ethers.isAddress(manager)) return fail(status, "Alamat pengelola tidak valid (0x diikuti 40 karakter heksadesimal).", form.elements.manager);
    const done = await runTx(
      form.querySelector("button[type=submit]"),
      status,
      (c) => c.createCampaign(title, region, form.elements.uri.value.trim(), metaHash, ethers.getAddress(manager)),
      `Kampanye "${title}" dibuat.`
    );
    if (done) {
      await ctx.refreshRoles();
      ctx.rerender();
    }
  });
}

function bindRecipientForm(ctx) {
  const form = ctx.main.querySelector("#recipient-form");
  const status = form.querySelector(".form-status");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const address = form.elements.address.value.trim();
    const name = form.elements.name.value.trim();
    const region = form.elements.region.value.trim();
    if (!ethers.isAddress(address)) return fail(status, "Alamat wallet penerima tidak valid.", form.elements.address);
    if (!name) return fail(status, "Nama penerima wajib diisi.", form.elements.name);
    if (!region) return fail(status, "Wilayah wajib diisi.", form.elements.region);
    const done = await runTx(
      form.querySelector("button[type=submit]"),
      status,
      (c) => c.registerRecipient(ethers.getAddress(address), name, Number(form.elements.role.value), region),
      `${name} terdaftar sebagai penerima terverifikasi.`
    );
    if (done) {
      await ctx.refreshRoles();
      ctx.rerender();
    }
  });
}

function bindRowActions(ctx) {
  ctx.main.addEventListener("click", async (e) => {
    const toggle = e.target.closest("[data-toggle-open]");
    const revoke = e.target.closest("[data-revoke]");
    if (toggle) {
      const id = Number(toggle.dataset.toggleOpen);
      const open = toggle.dataset.open !== "1";
      const status = ctx.main.querySelector(`[data-row-status="c${id}"]`);
      if (await runTx(toggle, status, (c) => c.setCampaignOpen(id, open), open ? "Kampanye dibuka kembali." : "Penerimaan donasi ditutup.")) ctx.rerender();
    } else if (revoke) {
      const a = revoke.dataset.revoke;
      const status = ctx.main.querySelector(`[data-row-status="${a}"]`);
      if (await runTx(revoke, status, (c) => c.revokeRecipient(a), "Verifikasi penerima dicabut.")) {
        await ctx.refreshRoles();
        ctx.rerender();
      }
    }
  });

  ctx.main.addEventListener("submit", async (e) => {
    const form = e.target.closest("[data-manager-form]");
    if (!form) return;
    e.preventDefault();
    const id = Number(form.dataset.managerForm);
    const status = ctx.main.querySelector(`[data-row-status="c${id}"]`);
    const v = form.elements.manager.value.trim();
    if (!ethers.isAddress(v)) return fail(status, "Alamat pengelola baru tidak valid.", form.elements.manager);
    if (await runTx(form.querySelector("button"), status, (c) => c.setCampaignManager(id, ethers.getAddress(v)), "Pengelola kampanye diganti.")) {
      await ctx.refreshRoles();
      ctx.rerender();
    }
  });
}
