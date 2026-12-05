// POST /api/auth/claim  { role, email, password, wallet, issuedAt, signature }
// Mengaktifkan akun atau mengatur ulang password dengan bukti kepemilikan wallet (tanda tangan pesan, tanpa biaya gas).
//  - Admin pertama: hanya bila belum ada admin, dan wallet penanda tangan = pemilik contract.
//  - Admin atau pengelola yang sudah terdaftar: wallet penanda tangan = wallet yang tertaut ke akun itu.
import { ethers } from "ethers";
import {
  handler, readJsonBody, send, HttpError, loadUsers, saveUsers, normEmail, validEmail, checkPassword, hashPassword,
  verifyClaimSignature, contractOwner, setSession, publicUser,
} from "../_lib/core.js";

export default handler({
  async POST(req, res) {
    const body = await readJsonBody(req);
    const role = body.role;
    const email = normEmail(body.email);
    if (!["admin", "pengelola"].includes(role)) throw new HttpError(400, "Jenis akun tidak valid.");
    if (!validEmail(email)) throw new HttpError(400, "Format email tidak valid.");
    checkPassword(body.password);
    const signer = verifyClaimSignature({ role, email, wallet: body.wallet, issuedAt: body.issuedAt, signature: body.signature });

    const users = await loadUsers();
    let user = users.find((u) => u.email === email);
    const hasAdmin = users.some((u) => u.role === "admin" && u.status === "active");

    if (!user && role === "admin" && !hasAdmin) {
      if (signer !== (await contractOwner())) throw new HttpError(403, "Admin pertama harus ditandatangani wallet pemilik contract.");
      user = { email, role: "admin", wallet: signer, status: "pending", createdAt: new Date().toISOString(), tokenVersion: 0 };
      users.push(user);
    }
    if (!user || user.role !== role || !user.wallet || ethers.getAddress(user.wallet) !== signer) {
      throw new HttpError(403, "Akun dengan email dan wallet ini tidak ditemukan. Minta admin mendaftarkan akun Anda dulu.");
    }
    user.passwordHash = await hashPassword(body.password);
    user.status = "active";
    user.failed = 0;
    user.lockUntil = 0;
    user.tokenVersion = (user.tokenVersion || 0) + 1; // sesi lama di perangkat lain otomatis batal
    user.activatedAt = new Date().toISOString();
    await saveUsers(users);
    await setSession(req, res, user);
    send(res, 200, { user: publicUser(user) });
  },
});
