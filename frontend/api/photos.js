// /api/photos
//   GET    ?campaign=N                 -> daftar foto lokasi kampanye (publik)
//   POST   ?campaign=N  (isi = gambar) -> unggah foto. Admin: semua kampanye. Pengelola: hanya kampanye yang
//                                         tercatat on-chain dengan wallet tertautnya. Header x-caption, x-location.
//   DELETE ?campaign=N&id=X            -> hapus foto (admin atau pengelola kampanye itu)
// Gambar dicek dari isi byte-nya (JPEG, PNG, WebP), bukan dari nama file. Sidik jari SHA-256 disimpan agar
// pengunjung bisa memastikan gambar tidak diganti diam-diam.
import crypto from "node:crypto";
import { handler, send, HttpError, requireUser, assertCanManage, readBody, query, randomId } from "./_lib/core.js";
import { putBuffer, readJSON, writeJSON, listPaths, remove } from "./_lib/store.js";

const MAX = 4 * 1024 * 1024;

function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: "jpg", type: "image/jpeg" };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: "png", type: "image/png" };
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return { ext: "webp", type: "image/webp" };
  return null;
}

const campaignParam = (req) => {
  const v = query(req).get("campaign");
  if (!/^\d{1,6}$/.test(v || "")) throw new HttpError(400, "Nomor kampanye tidak valid.");
  return Number(v);
};
const text = (v, max) => {
  let s = "";
  try {
    s = decodeURIComponent(String(v || ""));
  } catch {
    throw new HttpError(400, "Teks keterangan tidak valid.");
  }
  s = s.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (s.length > max) throw new HttpError(400, `Teks maksimal ${max} karakter.`);
  return s;
};

export default handler({
  async GET(req, res) {
    const id = campaignParam(req);
    const paths = (await listPaths(`fotometa/${id}/`)).filter((p) => p.endsWith(".json"));
    const metas = (await Promise.all(paths.map((p) => readJSON(p, null)))).filter(Boolean);
    metas.sort((a, b) => (a.uploadedAt < b.uploadedAt ? 1 : -1));
    send(res, 200, { photos: metas.map((m) => ({ ...m, url: `/api/foto?c=${m.campaign}&f=${m.id}.${m.ext}` })) }, { "Cache-Control": "public, max-age=20" });
  },

  async POST(req, res) {
    const user = await requireUser(req, ["admin", "pengelola"]);
    const campaign = campaignParam(req);
    await assertCanManage(user, campaign);
    const caption = text(req.headers["x-caption"], 200);
    const location = text(req.headers["x-location"], 120);
    if (!caption) throw new HttpError(400, "Keterangan foto wajib diisi.");
    const buf = await readBody(req, MAX);
    const kind = sniff(buf);
    if (!kind) throw new HttpError(415, "File harus gambar JPEG, PNG, atau WebP.");
    const id = randomId();
    const meta = {
      id,
      campaign,
      ext: kind.ext,
      type: kind.type,
      size: buf.length,
      sha256: crypto.createHash("sha256").update(buf).digest("hex"),
      caption,
      location,
      uploadedAt: new Date().toISOString(),
      uploaderRole: user.role,
      uploaderWallet: user.wallet,
    };
    await putBuffer(`foto/${campaign}/${id}.${kind.ext}`, buf, kind.type);
    await writeJSON(`fotometa/${campaign}/${id}.json`, meta);
    send(res, 201, { photo: { ...meta, url: `/api/foto?c=${campaign}&f=${id}.${kind.ext}` } });
  },

  async DELETE(req, res) {
    const user = await requireUser(req, ["admin", "pengelola"]);
    const campaign = campaignParam(req);
    const id = query(req).get("id") || "";
    if (!/^[0-9a-f]{24}$/.test(id)) throw new HttpError(400, "Nomor foto tidak valid.");
    await assertCanManage(user, campaign);
    const meta = await readJSON(`fotometa/${campaign}/${id}.json`, null);
    if (!meta) throw new HttpError(404, "Foto tidak ditemukan.");
    await remove(`foto/${campaign}/${id}.${meta.ext}`);
    await remove(`fotometa/${campaign}/${id}.json`);
    send(res, 200, { ok: true });
  },
});

