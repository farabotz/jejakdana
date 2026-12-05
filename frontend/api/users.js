// /api/users  (khusus admin)
//   GET                      -> daftar akun
//   POST { email, wallet }   -> daftarkan akun pengelola (status menunggu aktivasi oleh pemilik wallet)
//   DELETE ?email=           -> hapus akun pengelola
import { ethers } from "ethers";
import { handler, readJsonBody, send, HttpError, requireUser, loadUsers, saveUsers, normEmail, validEmail, publicUser, query } from "./_lib/core.js";

export default handler({
  async GET(req, res) {
    await requireUser(req, ["admin"]);
    send(res, 200, { users: (await loadUsers()).map(publicUser) });
  },
  async POST(req, res) {
    await requireUser(req, ["admin"]);
    const body = await readJsonBody(req);
    const email = normEmail(body.email);
    if (!validEmail(email)) throw new HttpError(400, "Format email tidak valid.");
    if (!ethers.isAddress(body.wallet)) throw new HttpError(400, "Alamat wallet pengelola tidak valid.");
    const users = await loadUsers();
    if (users.some((u) => u.email === email)) throw new HttpError(409, "Email ini sudah terdaftar.");
    const user = { email, role: "pengelola", wallet: ethers.getAddress(body.wallet), status: "pending", createdAt: new Date().toISOString(), tokenVersion: 0 };
    users.push(user);
    await saveUsers(users);
    send(res, 201, { user: publicUser(user) });
  },
  async DELETE(req, res) {
    const me = await requireUser(req, ["admin"]);
    const email = normEmail(query(req).get("email"));
    const users = await loadUsers();
    const target = users.find((u) => u.email === email);
    if (!target) throw new HttpError(404, "Akun tidak ditemukan.");
    if (target.role !== "pengelola" || target.email === me.email) throw new HttpError(400, "Hanya akun pengelola yang bisa dihapus dari sini.");
    await saveUsers(users.filter((u) => u.email !== email));
    send(res, 200, { ok: true });
  },
});
