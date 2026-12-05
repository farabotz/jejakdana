// GET /api/foto?c=N&f=<id>.<ext>  -> isi gambar. Nama file acak dan tidak pernah ditimpa, jadi aman di-cache lama.
import { handler, HttpError, query } from "./_lib/core.js";
import { getBuffer } from "./_lib/store.js";

const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

export default handler({
  async GET(req, res) {
    const q = query(req);
    const c = q.get("c") || "";
    const f = q.get("f") || "";
    const m = /^([0-9a-f]{24})\.(jpg|png|webp)$/.exec(f);
    if (!/^\d{1,6}$/.test(c) || !m) throw new HttpError(400, "Alamat foto tidak valid.");
    const buf = await getBuffer(`foto/${c}/${f}`);
    if (!buf) throw new HttpError(404, "Foto tidak ditemukan.");
    res.statusCode = 200;
    res.setHeader("Content-Type", TYPES[m[2]]);
    res.setHeader("Content-Length", String(buf.length));
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'");
    res.end(buf);
  },
});
