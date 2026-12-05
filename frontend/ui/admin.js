// Panel admin: wajib masuk dengan akun admin (email + password). Bagian on-chain (buat kampanye, buka/tutup,
// ganti pengelola, daftarkan/cabut penerima) tetap ditandatangani wallet admin di MetaMask. Bagian off-chain:
// akun pengelola dan foto lokasi.
import { ethers } from "ethers";
import { loadCampaigns, loadRecipients } from "../data.js";
import { html, mount, addr, roleLabel, ROLE_LABELS, hashFile, emptyState, campaignStatus, fmtEth, toast } from "./components.js";
import { gate, runTx, fail } from "./gate.js";
import { requireSession, panelHead, bindLogout } from "./panel.js";
import { photoPanel, bindPhotoPanel } from "./photos.js";
import { api, sameAddress } from "../session.js";
import { explainError } from "../chain.js";

export async function render(ctx) {
  const me = await requireSession(ctx, "admin", "Panel admin");
  if (!me) return;
  const [campaigns, recipients] = await Promise.all([loadCampaigns(), loadRecipients()]);
  if (!ctx.isCurrent()) return;

  mount(
    ctx.main,
    html`
      ${panelHead(me, "Panel admin", "Admin membuat kampanye, menunjuk pengelola, memverifikasi penerima, mengelola akun pengelola, dan mengunggah foto lokasi. Admin tidak bisa menarik dana dari contract.")}
      <div class="panel-grid">
        ${photoPanel(campaigns)}
        <section class="panel" aria-labelledby="accounts-title">
          <h2 id="accounts-title">Akun pengelola</h2>
          <p class="hint">Daftarkan email pengelola dan wallet-nya. Pengelola mengaktifkan akun sendiri di halaman masuk pengelola dengan menandatangani pesan dari wallet itu, jadi admin tidak pernah tahu password-nya.</p>
          <form class="form" id="account-form" novalidate>
            <div class="field"><label for="a-email">Email pengelola</label><input id="a-email" name="email" type="email" autocomplete="off" placeholder="nama@lembaga.or.id"></div>
            <div class="field"><label for="a-wallet">Wallet pengelola</label><input id="a-wallet" name="wallet" class="mono" autocomplete="off" spellcheck="false" placeholder="0x…"></div>
            <button class="btn btn-forest" type="submit">Daftarkan akun pengelola</button>
            <p class="form-status" aria-live="polite"></p>
          </form>
          <div id="account-list"></div>
        </section>
      </div>
      <div id="onchain-zone" class="onchain-zone"></div>
    `
  );
  bindLogout(ctx);
  bindPhotoPanel(ctx);
  bindAccounts(ctx, campaigns);

  const zone = ctx.main.querySelector("#onchain-zone");
  const ok = gate(ctx, {
    title: "Transaksi on-chain",
    target: zone,
    allowed: ctx.roles?.isAdmin && sameAddress(ctx.wallet.account, me.wallet),
    needText: `Membuat kampanye dan memverifikasi penerima ditandatangani di MetaMask dengan wallet admin ${me.wallet}.`,
  });
  if (!ok) return;

  mount(
    zone,
    html`
      <h2 class="zone-title">Transaksi on-chain</h2>
      <div class="panel-grid">
        <section class="panel" aria-labelledby="new-campaign">
          <h2 id="new-campaign">Buat kampanye</h2>
          <form class="form" id="campaign-form" novalidate>
            <div class="field"><label for="c-title">Judul</label><input id="c-title" name="title" required placeholder="Banjir Jambi 2026"></div>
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

function bindAccounts(ctx, campaigns) {
  const form = ctx.main.querySelector("#account-form");
  const status = form.querySelector(".form-status");
  const list = ctx.main.querySelector("#account-list");
  const managerOf = (w) => campaigns.filter((c) => w && c.manager.toLowerCase() === w.toLowerCase()).map((c) => `#${c.id}`);

  const show = async () => {
    try {
      const { users } = await api("/api/users");
      if (!ctx.isCurrent()) return;
      const rows = users.filter((u) => u.role === "pengelola");
      mount(
        list,
        rows.length
          ? html`<ul class="admin-list account-list">${rows.map(
              (u) => html`<li class="admin-row">
                <div class="admin-row-main">
                  <p class="cell-title">${u.email}</p>
                  <p class="cell-sub">Wallet ${addr(u.wallet)} · kampanye on-chain: ${managerOf(u.wallet).join(", ") || "belum ada"}</p>
                  ${u.status === "active" ? html`<span class="badge badge-ok">Aktif</span>` : html`<span class="badge badge-wait">Menunggu aktivasi</span>`}
                </div>
                <div class="admin-row-actions">
                  <button class="btn btn-danger" type="button" data-del-account="${u.email}">Hapus akun</button>
                </div>
              </li>`
            )}</ul>`
          : html`<p class="hint">Belum ada akun pengelola.</p>`
      );
    } catch (err) {
      mount(list, html`<p class="hint">Daftar akun tidak bisa dimuat: ${explainError(err)}</p>`);
    }
  };
  show();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = form.elements.email.value.trim();
    const wallet = form.elements.wallet.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return fail(status, "Format email tidak valid.", form.elements.email);
    if (!ethers.isAddress(wallet)) return fail(status, "Alamat wallet pengelola tidak valid.", form.elements.wallet);
    const btn = form.querySelector("button");
    btn.disabled = true;
    try {
      await api("/api/users", { method: "POST", body: { email, wallet } });
      status.className = "form-status";
      status.textContent = `Akun ${email} terdaftar. Minta pengelola mengaktifkannya di halaman masuk pengelola.`;
      form.reset();
      show();
    } catch (err) {
      fail(status, explainError(err));
    } finally {
      btn.disabled = false;
    }
  });

  list.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-del-account]");
    if (!b || !confirm(`Hapus akun ${b.dataset.delAccount}? Akun itu langsung tidak bisa masuk lagi.`)) return;
    b.disabled = true;
    try {
      await api(`/api/users?email=${encodeURIComponent(b.dataset.delAccount)}`, { method: "DELETE" });
      toast("Akun pengelola dihapus.", "ok");
      show();
    } catch (err) {
      b.disabled = false;
      toast(explainError(err), "error");
    }
  });
}
