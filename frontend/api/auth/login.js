// POST /api/auth/login  { email, password, role }  -> sesi cookie
// Admin dan pengelola masuk lewat halaman berbeda; akun pengelola tidak bisa masuk lewat halaman admin, dan sebaliknya.
import { handler, readJsonBody, send, HttpError, loadUsers, saveUsers, normEmail, comparePassword, dummyHash, setSession, publicUser } from "../_lib/core.js";

const MAX_FAIL = 5;
const LOCK_MS = 15 * 60 * 1000;

export default handler({
  async POST(req, res) {
    const { email: rawEmail, password, role } = await readJsonBody(req);
    const email = normEmail(rawEmail);
    if (!email || typeof password !== "string" || !["admin", "pengelola"].includes(role)) throw new HttpError(400, "Email, password, dan jenis akun wajib diisi.");
    const users = await loadUsers();
    const user = users.find((u) => u.email === email);
    if (user?.lockUntil && user.lockUntil > Date.now()) {
      throw new HttpError(429, "Terlalu banyak percobaan gagal. Coba lagi 15 menit lagi.");
    }
    const ok = user && user.passwordHash ? await comparePassword(password, user.passwordHash) : (await comparePassword(password, await dummyHash()), false);
    if (!ok || user.status !== "active" || user.role !== role) {
      if (user) {
        user.failed = (user.failed || 0) + 1;
        if (user.failed >= MAX_FAIL) {
          user.lockUntil = Date.now() + LOCK_MS;
          user.failed = 0;
        }
        await saveUsers(users);
      }
      // Pesan sama untuk semua kegagalan agar keberadaan akun tidak bocor.
      throw new HttpError(401, "Email atau password salah, atau akun belum diaktifkan untuk panel ini.");
    }
    user.failed = 0;
    user.lockUntil = 0;
    user.lastLoginAt = new Date().toISOString();
    await saveUsers(users);
    await setSession(req, res, user);
    send(res, 200, { user: publicUser(user) });
  },
});
