// POST /api/auth/logout
import { handler, send, clearSession } from "../_lib/core.js";

export default handler({
  async POST(req, res) {
    clearSession(req, res);
    send(res, 200, { ok: true });
  },
});
