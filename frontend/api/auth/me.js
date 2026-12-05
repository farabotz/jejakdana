// GET /api/auth/me  -> akun yang sedang masuk, atau { user: null }
import { handler, send, currentUser, publicUser, loadUsers } from "../_lib/core.js";

export default handler({
  async GET(req, res) {
    const u = await currentUser(req);
    const hasAdmin = (await loadUsers()).some((x) => x.role === "admin" && x.status === "active");
    send(res, 200, { user: u ? publicUser(u) : null, hasAdmin });
  },
});
