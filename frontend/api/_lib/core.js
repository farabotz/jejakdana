// Inti API: HTTP, sesi (JWT di cookie HttpOnly), akun, dan pembacaan contract untuk otorisasi.
// Otorisasi berlapis:
//   1. Login email + password menentukan siapa Anda (admin atau pengelola).
//   2. Akun ditautkan ke alamat wallet. Hak pengelola atas kampanye dibaca dari contract (campaign.manager),
//      dan admin dibuat pertama kali hanya oleh wallet pemilik contract. Transaksi on-chain tetap lewat MetaMask.
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { ethers } from "ethers";
import { CONFIG } from "../../config.js";
import { readJSON, writeJSON } from "./store.js";

// ---------------- HTTP ----------------

export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Membungkus handler: metode yang diizinkan, CSRF untuk perubahan data, dan error yang rapi. */
export function handler(methods) {
  return async (req, res) => {
    try {
      const fn = methods[req.method];
      if (!fn) throw new HttpError(405, "Metode tidak diizinkan.");
      // Perubahan data wajib membawa header khusus: browser lain tidak bisa mengirimnya lintas situs tanpa izin CORS.
      if (req.method !== "GET" && req.headers["x-jejakdana"] !== "1") throw new HttpError(403, "Permintaan ditolak.");
      await fn(req, res);
    } catch (err) {
      const status = err.status || 500;
      if (status === 500) console.error(err);
      send(res, status, { error: status === 500 ? "Terjadi kesalahan di server. Coba lagi sebentar lagi." : err.message });
    }
  };
}

export async function readBody(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, "Ukuran data terlalu besar.");
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

export async function readJsonBody(req) {
  const b = await readBody(req);
  try {
    return JSON.parse(b.toString("utf8") || "{}");
  } catch {
    throw new HttpError(400, "Format data tidak valid.");
  }
}

export const query = (req) => new URL(req.url, "http://x").searchParams;

// ---------------- akun ----------------

const USERS = "auth/users.json";
export const loadUsers = async () => (await readJSON(USERS, { users: [] })).users;
export const saveUsers = (users) => writeJSON(USERS, { users });
export const normEmail = (e) => String(e || "").trim().toLowerCase();
export const validEmail = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e);
export const publicUser = (u) => ({ email: u.email, role: u.role, wallet: u.wallet, status: u.status, createdAt: u.createdAt });

export function checkPassword(pw) {
  if (typeof pw !== "string" || pw.length < 10) throw new HttpError(400, "Password minimal 10 karakter.");
  if (pw.length > 128) throw new HttpError(400, "Password maksimal 128 karakter.");
}
export const hashPassword = (pw) => bcrypt.hash(pw, 11);
export const comparePassword = (pw, hash) => bcrypt.compare(pw, hash);
// Dipakai saat email tidak ditemukan, agar waktu respons sama dan email tidak bisa ditebak dari kecepatan.
let dummy = null;
export const dummyHash = async () => (dummy ||= await bcrypt.hash(crypto.randomBytes(16).toString("hex"), 11));

// ---------------- sesi ----------------

const COOKIE = "jd_session";
const MAX_AGE = 8 * 60 * 60;

function secret() {
  const s = process.env.AUTH_SECRET;
  if (s && s.length >= 32) return new TextEncoder().encode(s);
  if (process.env.VERCEL) throw new Error("AUTH_SECRET belum diatur di Vercel.");
  return new TextEncoder().encode("jejakdana-dev-secret-hanya-untuk-lokal-0123456789");
}

const isHttps = (req) => (req.headers["x-forwarded-proto"] || "").includes("https") || !!process.env.VERCEL;

export async function setSession(req, res, user) {
  const token = await new SignJWT({ role: user.role, v: user.tokenVersion || 0 })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.email)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  res.setHeader("Set-Cookie", `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${MAX_AGE}${isHttps(req) ? "; Secure" : ""}`);
}

export function clearSession(req, res) {
  res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0${isHttps(req) ? "; Secure" : ""}`);
}

/** Mengembalikan akun aktif dari cookie sesi, atau null. Sesi batal bila akun dihapus atau password diganti. */
export async function currentUser(req) {
  const raw = (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  if (!raw) return null;
  try {
    const { payload } = await jwtVerify(raw.slice(COOKIE.length + 1), secret(), { algorithms: ["HS256"] });
    const user = (await loadUsers()).find((u) => u.email === payload.sub);
    if (!user || user.status !== "active" || (user.tokenVersion || 0) !== payload.v) return null;
    return user;
  } catch {
    return null;
  }
}

export async function requireUser(req, roles) {
  const u = await currentUser(req);
  if (!u) throw new HttpError(401, "Silakan masuk terlebih dulu.");
  if (roles && !roles.includes(u.role)) throw new HttpError(403, "Akun ini tidak punya akses ke fitur ini.");
  return u;
}

// ---------------- contract ----------------

let contract = null;
function jd() {
  if (!contract) {
    const provider = new ethers.JsonRpcProvider(CONFIG.rpcUrl, CONFIG.chainId, { staticNetwork: true });
    contract = new ethers.Contract(CONFIG.address, CONFIG.abi, provider);
  }
  return contract;
}

export const contractOwner = async () => ethers.getAddress(await jd().owner());

export async function campaignManager(id) {
  const count = Number(await jd().campaignCount());
  if (!Number.isInteger(id) || id < 0 || id >= count) throw new HttpError(404, "Kampanye tidak ditemukan.");
  const c = await jd().getCampaign(id);
  return ethers.getAddress(c.manager);
}

/** Admin boleh semua kampanye; pengelola hanya kampanye yang tercatat on-chain dengan wallet tertautnya. */
export async function assertCanManage(user, campaignId) {
  const manager = await campaignManager(campaignId);
  if (user.role === "admin") return;
  if (user.role === "pengelola" && user.wallet && ethers.getAddress(user.wallet) === manager) return;
  throw new HttpError(403, "Akun Anda bukan pengelola kampanye ini.");
}

// ---------------- tanda tangan wallet ----------------

export function claimMessage({ role, email, wallet, issuedAt }) {
  return `JejakDana\nAksi: aktivasi atau atur ulang akun ${role}\nEmail: ${email}\nWallet: ${wallet}\nWaktu: ${issuedAt}`;
}

export function verifyClaimSignature({ role, email, wallet, issuedAt, signature }) {
  const t = Date.parse(issuedAt);
  if (!Number.isFinite(t) || Math.abs(Date.now() - t) > 10 * 60 * 1000) throw new HttpError(400, "Tanda tangan kedaluwarsa. Ulangi lagi.");
  if (!ethers.isAddress(wallet)) throw new HttpError(400, "Alamat wallet tidak valid.");
  let signer;
  try {
    signer = ethers.verifyMessage(claimMessage({ role, email, wallet: ethers.getAddress(wallet), issuedAt }), signature);
  } catch {
    throw new HttpError(400, "Tanda tangan tidak valid.");
  }
  if (signer !== ethers.getAddress(wallet)) throw new HttpError(403, "Tanda tangan bukan dari wallet tersebut.");
  return signer;
}

export const randomId = () => crypto.randomBytes(12).toString("hex");
