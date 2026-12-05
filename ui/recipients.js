// Daftar penerima terverifikasi beserta total dana yang pernah diterima dan jumlah konfirmasi.
import { loadRecipients } from "../data.js";
import { html, mount, fmtEth, fmtDay, addr, roleLabel, emptyState } from "./components.js";

export async function render(ctx) {
  const list = await loadRecipients({ withStats: true });
  if (!ctx.isCurrent()) return;
  list.sort((a, b) => Number(b.verified) - Number(a.verified) || (b.totalReceived > a.totalReceived ? 1 : -1));
  const verified = list.filter((r) => r.verified).length;

  mount(
    ctx.main,
    html`
      <header class="page-head">
        <h1>Penerima terverifikasi</h1>
        <p class="lede">Dana kampanye hanya bisa dikirim ke alamat wallet di daftar ini. Admin memverifikasi posko, relawan,
          vendor, penyintas, dan lembaga sebelum mereka bisa menerima dana. Verifikasi yang dicabut tetap terlihat beserta riwayatnya.</p>
        <p class="muted">${verified} terverifikasi dari ${list.length} alamat yang pernah didaftarkan.</p>
      </header>
      ${list.length === 0
        ? emptyState("Belum ada penerima", "Admin mendaftarkan penerima lewat Panel admin. Setelah itu penerima tampil di sini.")
        : html`<div class="table-wrap">
            <table class="table" data-testid="recipients-table">
              <thead>
                <tr>
                  <th scope="col">Penerima</th>
                  <th scope="col">Peran</th>
                  <th scope="col">Status</th>
                  <th scope="col" class="r">Total diterima</th>
                  <th scope="col" class="r">Konfirmasi</th>
                </tr>
              </thead>
              <tbody>
                ${list.map(
                  (r) => html`<tr class="${r.verified ? "" : "row-revoked"}">
                    <td data-label="Penerima">
                      <span class="cell-title">${r.name}</span>
                      <span class="cell-sub">${r.region} · ${addr(r.address)}</span>
                    </td>
                    <td data-label="Peran">${roleLabel(r.role)}</td>
                    <td data-label="Status">
                      ${r.verified
                        ? html`<span class="badge badge-ok">Terverifikasi</span> <span class="cell-sub">sejak ${fmtDay(r.verifiedAt)}</span>`
                        : html`<span class="badge badge-bad">Verifikasi dicabut</span>`}
                    </td>
                    <td data-label="Total diterima" class="r num">${fmtEth(r.totalReceived)}</td>
                    <td data-label="Konfirmasi" class="r num">${r.confirmedCount} dari ${r.disbursements.length} penyaluran</td>
                  </tr>`
                )}
              </tbody>
            </table>
          </div>`}
    `
  );
}
