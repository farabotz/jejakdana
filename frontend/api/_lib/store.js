// Penyimpanan untuk API: Vercel Blob privat di produksi, folder lokal .data/ saat pengembangan dan pengujian.
// Semua isi privat. Foto ditampilkan lewat /api/foto, bukan lewat URL Blob langsung.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const useBlob = !!process.env.BLOB_READ_WRITE_TOKEN;
const LOCAL_DIR = process.env.JD_DATA_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.data");
let blob = null;
const blobLib = async () => (blob ||= await import("@vercel/blob"));

const safe = (p) => {
  if (!/^[a-z0-9/_.-]+$/i.test(p) || p.includes("..")) throw new Error("path tidak valid");
  return p;
};
const localPath = (p) => path.join(LOCAL_DIR, safe(p));

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const c of stream) chunks.push(typeof c === "string" ? Buffer.from(c) : Buffer.from(c));
  return Buffer.concat(chunks);
}

export async function getBuffer(p) {
  if (useBlob) {
    const { get } = await blobLib();
    const r = await get(safe(p), { access: "private", useCache: false }).catch(() => null);
    if (!r || !r.stream) return null;
    return streamToBuffer(r.stream);
  }
  try {
    return await fs.readFile(localPath(p));
  } catch {
    return null;
  }
}

export async function putBuffer(p, buf, contentType) {
  if (useBlob) {
    const { put } = await blobLib();
    await put(safe(p), buf, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true });
    return;
  }
  const f = localPath(p);
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, buf);
}

export async function remove(p) {
  if (useBlob) {
    const { list, del } = await blobLib();
    const { blobs } = await list({ prefix: safe(p), limit: 5 });
    const hit = blobs.filter((b) => b.pathname === p).map((b) => b.url);
    if (hit.length) await del(hit);
    return;
  }
  await fs.rm(localPath(p), { force: true });
}

export async function listPaths(prefix) {
  if (useBlob) {
    const { list } = await blobLib();
    const out = [];
    let cursor;
    do {
      const r = await list({ prefix: safe(prefix), cursor, limit: 1000 });
      out.push(...r.blobs.map((b) => b.pathname));
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
    return out;
  }
  const dir = localPath(prefix);
  try {
    const names = await fs.readdir(dir);
    return names.map((n) => path.posix.join(prefix.replace(/\/$/, ""), n));
  } catch {
    return [];
  }
}

export async function readJSON(p, fallback) {
  const b = await getBuffer(p);
  if (!b) return fallback;
  try {
    return JSON.parse(b.toString("utf8"));
  } catch {
    return fallback;
  }
}

export const writeJSON = (p, obj) => putBuffer(p, Buffer.from(JSON.stringify(obj, null, 2)), "application/json");
