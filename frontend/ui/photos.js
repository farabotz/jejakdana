// Foto lokasi bencana: galeri publik di halaman kampanye dan pengunggah di panel admin/pengelola.
// Foto disimpan di luar blockchain (server JejakDana). Sidik jari SHA-256 tiap foto ditampilkan agar penggantian
// diam-diam bisa ketahuan. Sebelum diunggah, foto diperkecil di browser dan disimpan ulang sebagai JPEG,
// sehingga metadata EXIF (termasuk koordinat GPS dari kamera HP) ikut terbuang.
import { html, mount, fmtDay, toast } from "./components.js";
import { api } from "../session.js";
import { explainError } from "../chain.js";

const fmtTime = (iso) => fmtDay(Math.floor(Date.parse(iso) / 1000));

export async function loadPhotos(campaignId) {
  const r = await api(`/api/photos?campaign=${campaignId}`);
  return r.photos || [];
}

/** Galeri publik. Menangani muat, kosong, dan gagal. */
export async function renderGallery(box, campaignId, isCurrent = () => true) {
  mount(box, html`<p class="hint" role="status">Memuat foto lokasi…</p>`);
  let photos;
  try {
    photos = await loadPhotos(campaignId);
  } catch (err) {
    if (!isCurrent()) return;
    mount(box, html`<p class="hint">Foto lokasi tidak bisa dimuat: ${explainError(err)}</p>`);
    return;
  }
  if (!isCurrent()) return;
  if (!photos.length) {
    mount(box, html`<div class="state state-empty"><p class="state-title">Belum ada foto lokasi</p>
      <p>Foto lokasi diunggah oleh admin atau pengelola kampanye ini dari lapangan.</p></div>`);
    return;
  }
  mount(
    box,
    html`<ul class="photo-grid">
      ${photos.map(
        (p) => html`<li>
          <figure class="photo">
            <a href="${p.url}" target="_blank" rel="noopener" aria-label="Buka foto ukuran penuh: ${p.caption}">
              <img src="${p.url}" alt="${p.caption}${p.location ? `, ${p.location}` : ""}" loading="lazy" decoding="async" width="800" height="600">
            </a>
            <figcaption>
              <span class="photo-caption">${p.caption}</span>
              <span class="photo-meta">${p.location ? `${p.location} · ` : ""}diunggah ${p.uploaderRole} ${fmtTime(p.uploadedAt)}</span>
              <span class="photo-hash mono" title="SHA-256 ${p.sha256}">SHA-256 ${p.sha256.slice(0, 16)}…</span>
            </figcaption>
          </figure>
        </li>`
      )}
    </ul>`
  );
}

/** Perkecil ke sisi terpanjang 2000 px dan simpan ulang sebagai JPEG (membuang EXIF). */
async function prepareImage(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Pilih file gambar JPEG, PNG, atau WebP.");
  if (file.size > 25 * 1024 * 1024) throw new Error("File terlalu besar (maksimal 25 MB sebelum diperkecil).");
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error("File gambar rusak atau formatnya tidak bisa dibaca browser ini.");
  }
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  for (const q of [0.85, 0.75, 0.6]) {
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", q));
    if (blob && blob.size <= 3.8 * 1024 * 1024) return blob;
  }
  throw new Error("Foto masih terlalu besar setelah diperkecil.");
}

/** Bagian panel: unggah foto ke kampanye yang boleh dikelola dan hapus foto. */
export function photoPanel(campaigns) {
  if (!campaigns.length) {
    return html`<section class="panel" aria-labelledby="photo-title">
      <h2 id="photo-title">Foto lokasi</h2>
      <p class="hint">Belum ada kampanye yang bisa Anda kelola. Foto bisa diunggah setelah Anda ditunjuk sebagai pengelola kampanye on-chain.</p>
    </section>`;
  }
  return html`<section class="panel" aria-labelledby="photo-title">
    <h2 id="photo-title">Foto lokasi</h2>
    <p class="hint">Unggah foto asli dari lokasi bencana. Foto tampil di halaman kampanye. Data lokasi GPS dari kamera dihapus otomatis sebelum diunggah.</p>
    <form class="form" id="photo-form" novalidate>
      <div class="field">
        <label for="p-campaign">Kampanye</label>
        <select id="p-campaign" name="campaign">${campaigns.map((c) => html`<option value="${c.id}">#${c.id} ${c.title}</option>`)}</select>
      </div>
      <div class="field">
        <label for="p-file">File foto (JPEG, PNG, atau WebP)</label>
        <input id="p-file" name="file" type="file" accept="image/jpeg,image/png,image/webp">
      </div>
      <div class="field"><label for="p-caption">Keterangan</label><input id="p-caption" name="caption" maxlength="200" placeholder="Contoh: Tenda pengungsi di lapangan kelurahan"></div>
      <div class="field"><label for="p-location">Lokasi (opsional)</label><input id="p-location" name="location" maxlength="120" placeholder="Desa, kecamatan"></div>
      <button class="btn btn-forest" type="submit">Unggah foto</button>
      <p class="form-status" aria-live="polite"></p>
    </form>
    <h3>Foto di kampanye terpilih</h3>
    <div id="photo-list"></div>
  </section>`;
}

export function bindPhotoPanel(ctx) {
  const form = ctx.main.querySelector("#photo-form");
  if (!form) return;
  const status = form.querySelector(".form-status");
  const list = ctx.main.querySelector("#photo-list");
  const el = form.elements;
  const fail = (msg, field) => {
    status.textContent = msg;
    status.className = "form-status err";
    field?.focus();
  };

  const showList = async () => {
    const id = Number(el.campaign.value);
    mount(list, html`<p class="hint" role="status">Memuat foto…</p>`);
    try {
      const photos = await loadPhotos(id);
      if (!ctx.isCurrent()) return;
      mount(
        list,
        photos.length
          ? html`<ul class="photo-admin">${photos.map(
              (p) => html`<li>
                <img src="${p.url}" alt="${p.caption}" width="96" height="72" loading="lazy">
                <span><strong>${p.caption}</strong><span class="cell-sub">${p.location || "Lokasi tidak diisi"} · ${fmtTime(p.uploadedAt)}</span></span>
                <button class="btn btn-danger" type="button" data-del-photo="${p.id}" aria-label="Hapus foto ${p.caption}">Hapus</button>
              </li>`
            )}</ul>`
          : html`<p class="hint">Belum ada foto di kampanye ini.</p>`
      );
    } catch (err) {
      mount(list, html`<p class="hint">Daftar foto tidak bisa dimuat: ${explainError(err)}</p>`);
    }
  };
  el.campaign.addEventListener("change", showList);
  showList();

  list.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-del-photo]");
    if (!b) return;
    if (!confirm("Hapus foto ini dari halaman kampanye?")) return;
    b.disabled = true;
    try {
      await api(`/api/photos?campaign=${el.campaign.value}&id=${b.dataset.delPhoto}`, { method: "DELETE" });
      toast("Foto dihapus.", "ok");
      showList();
    } catch (err) {
      b.disabled = false;
      toast(explainError(err), "error");
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = el.file.files?.[0];
    const caption = el.caption.value.trim();
    if (!file) return fail("Pilih file foto.", el.file);
    if (!caption) return fail("Keterangan foto wajib diisi.", el.caption);
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    status.className = "form-status";
    status.textContent = "Memperkecil foto…";
    try {
      const blob = await prepareImage(file);
      status.textContent = "Mengunggah…";
      await api(`/api/photos?campaign=${el.campaign.value}`, {
        method: "POST",
        raw: blob,
        headers: { "content-type": "image/jpeg", "x-caption": encodeURIComponent(caption), "x-location": encodeURIComponent(el.location.value.trim()) },
      });
      status.textContent = "Foto terunggah dan tampil di halaman kampanye.";
      toast("Foto lokasi terunggah.", "ok");
      const cid = el.campaign.value;
      form.reset();
      el.campaign.value = cid;
      showList();
    } catch (err) {
      fail(err.status ? explainError(err) : err.message);
    } finally {
      btn.disabled = false;
    }
  });
}
