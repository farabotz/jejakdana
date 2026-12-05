// Server lokal: melayani frontend/ seperti hosting statis dan menjalankan frontend/api/*.js seperti Vercel Functions.
// Data API (akun, foto) disimpan di folder .data/ (atau JD_DATA_DIR). Pemakaian: node scripts/dev-server.mjs [port]
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "frontend");
const PORT = Number(process.argv[2] || process.env.PORT || 5173);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

async function api(req, res, pathname) {
  const rel = pathname.replace(/^\/api\//, "").replace(/\/$/, "");
  if (!/^[a-z0-9/-]+$/i.test(rel) || rel.split("/").some((s) => s.startsWith("_"))) {
    res.writeHead(404).end();
    return;
  }
  const file = path.join(ROOT, "api", `${rel}.js`);
  try {
    await fs.access(file);
  } catch {
    res.writeHead(404, { "Content-Type": "application/json" }).end('{"error":"Tidak ditemukan."}');
    return;
  }
  const mod = await import(pathToFileURL(file).href);
  await mod.default(req, res);
}

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://localhost");
    if (pathname.startsWith("/api/")) return await api(req, res, pathname);
    let file = path.join(ROOT, decodeURIComponent(pathname));
    if (!file.startsWith(ROOT) || file.includes(`${path.sep}api${path.sep}`)) {
      res.writeHead(404).end();
      return;
    }
    const st = await fs.stat(file).catch(() => null);
    if (st?.isDirectory()) file = path.join(file, "index.html");
    const body = await fs.readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(body);
  } catch (err) {
    if (!res.headersSent) res.writeHead(err.code === "ENOENT" ? 404 : 500);
    res.end();
  }
});

server.listen(PORT, "127.0.0.1", () => console.log(`JejakDana lokal: http://127.0.0.1:${PORT}`));
