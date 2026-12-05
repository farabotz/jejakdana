// Lacak donasi saya: donasi per kampanye + ESTIMASI porsi penyaluran secara proporsional.
import { ethers } from "ethers";
import { reader } from "../chain.js";
import { loadCampaign, loadDonations, loadCampaignDisbursements, recipientMap } from "../data.js";
import { html, mount, fmtEth, fmtDate, pct, roleLabel, emptyState, errorState } from "./components.js";

export async function render(ctx) {
  const fromUrl = ctx.params[0];
  const target = fromUrl || ctx.wallet.account || "";

  mount(
    ctx.main,
    html`
      <header class="page-head">
        <h1>Lacak donasi saya</h1>
        <p class="lede">Masukkan alamat wallet yang Anda pakai untuk berdonasi. Tidak perlu menghubungkan wallet.</p>
      </header>
      <form class="form form-inline" id="track-form" novalidate>
        <div class="field">
          <label for="track-address">Alamat wallet donatur</label>
          <input id="track-address" name="address" class="mono" autocomplete="off" spellcheck="false" placeholder="0x…" value="${target}">
        </div>
        <button class="btn btn-forest" type="submit">Tampilkan donasi</button>
      </form>
      <div class="notice">
        <p><strong>Ini estimasi, bukan jejak koin per koin.</strong> Dana semua donatur dalam satu kampanye tercampur di contract,
          sehingga tidak ada cara memastikan koin milik donatur tertentu dikirim ke penerima tertentu.
          Porsi Anda dihitung proporsional: (donasi Anda ÷ total donasi kampanye) × setiap penyaluran.</p>
      </div>
      <div id="track-result"></div>
    `
  );

  const form = ctx.main.querySelector("#track-form");
  const result = ctx.main.querySelector("#track-result");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = form.address.value.trim();
    if (!ethers.isAddress(v)) {
      mount(result, errorState("Alamat tidak valid", "Alamat wallet Ethereum diawali 0x dan terdiri dari 40 karakter heksadesimal.", { retry: false }));
      form.address.focus();
      return;
    }
    const checksum = ethers.getAddress(v);
    if (location.hash !== `#/lacak/${checksum}`) location.hash = `#/lacak/${checksum}`;
    else showDonor(ctx, result, checksum);
  });

  if (target && ethers.isAddress(target)) await showDonor(ctx, result, ethers.getAddress(target));
}

async function showDonor(ctx, el, donor) {
  mount(el, html`<div class="state state-loading" role="status">Membaca donasi untuk alamat ini…</div>`);
  const ids = (await reader().getDonorCampaigns(donor)).map(Number);
  if (!ctx.isCurrent()) return;
  if (ids.length === 0) {
    mount(el, emptyState("Belum ada donasi dari alamat ini", "Pastikan alamatnya benar dan jaringan yang dipakai sama dengan yang tertera di footer."));
    return;
  }

  const blocks = await Promise.all(
    ids.map(async (id) => {
      const [campaign, total, donations, disbursements] = await Promise.all([
        loadCampaign(id),
        reader().donorTotals(id, donor),
        loadDonations(id),
        loadCampaignDisbursements(id),
      ]);
      return { campaign, total, mine: donations.filter((d) => d.donor === donor), disbursements };
    })
  );
  const recipients = await recipientMap(blocks.flatMap((b) => b.disbursements.map((d) => d.recipient)));
  if (!ctx.isCurrent()) return;

  const grand = blocks.reduce((a, b) => a + b.total, 0n);
  const grandEst = blocks.reduce((a, b) => a + (b.total * b.campaign.totalDisbursed) / b.campaign.totalDonated, 0n);

  mount(
    el,
    html`
      <dl class="stat-row" aria-label="Ringkasan donasi alamat ini">
        <div class="stat stat-in"><dt>Total donasi Anda</dt><dd class="num" data-testid="track-total">${fmtEth(grand)}</dd></div>
        <div class="stat stat-out"><dt>Estimasi sudah tersalurkan</dt><dd class="num">${fmtEth(grandEst)}</dd></div>
        <div class="stat"><dt>Kampanye</dt><dd class="num">${blocks.length}</dd></div>
      </dl>
      ${blocks.map((b) => donorBlock(b, recipients))}
    `
  );
}

function donorBlock({ campaign: c, total, mine, disbursements }, recipients) {
  const share = (amount) => (total * amount) / c.totalDonated;
  const perRecipient = new Map();
  for (const d of disbursements) perRecipient.set(d.recipient, (perRecipient.get(d.recipient) || 0n) + d.amount);
  const estDisbursed = share(c.totalDisbursed);

  return html`<section class="track-block" data-testid="track-block">
    <h2><a href="#/kampanye/${c.id}">${c.title}</a></h2>
    <p class="muted">Donasi Anda ${fmtEth(total)} = ${pct(total, c.totalDonated)}% dari total ${fmtEth(c.totalDonated)} di kampanye ini.</p>

    <h3>Donasi Anda</h3>
    <ul class="plain-list">
      ${mine.map((d) => html`<li><span class="num">${fmtEth(d.amount)}</span> · ${fmtDate(d.timestamp)}${d.message ? html` · “${d.message}”` : ""}</li>`)}
    </ul>

    <h3>Estimasi porsi Anda dalam penyaluran</h3>
    ${perRecipient.size === 0
      ? html`<p class="muted">Belum ada penyaluran dari kampanye ini. Seluruh porsi Anda masih tersimpan di contract.</p>`
      : html`<div class="table-wrap"><table class="table">
          <thead><tr><th scope="col">Penerima</th><th scope="col" class="r">Total ke penerima</th><th scope="col" class="r">Estimasi porsi Anda</th></tr></thead>
          <tbody>
            ${[...perRecipient.entries()].map(([a, amount]) => {
              const r = recipients.get(a);
              return html`<tr>
                <td data-label="Penerima">${r?.name || a} <span class="cell-sub">${roleLabel(r?.role)}</span></td>
                <td data-label="Total ke penerima" class="r num">${fmtEth(amount)}</td>
                <td data-label="Estimasi porsi Anda" class="r num">${fmtEth(share(amount), { maxDecimals: 6 })}</td>
              </tr>`;
            })}
            <tr class="row-total">
              <td data-label="Penerima">Masih di contract (belum disalurkan)</td>
              <td data-label="Total ke penerima" class="r num">${fmtEth(c.totalDonated - c.totalDisbursed)}</td>
              <td data-label="Estimasi porsi Anda" class="r num">${fmtEth(total - estDisbursed, { maxDecimals: 6 })}</td>
            </tr>
          </tbody>
        </table></div>`}
  </section>`;
}
