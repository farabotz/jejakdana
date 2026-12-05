// Sesi panel admin dan pengelola (email + password) dan pemanggil API kecil di /api.
// Donasi dan halaman publik tidak memakai modul ini: tanpa login.
import { ethers } from "ethers";
import { connectWallet, walletState, hasMetaMask, UserFacingError } from "./chain.js";

let cached = null;

export async function api(path, { method = "GET", body, raw, headers = {} } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: { ...(raw ? {} : { "content-type": "application/json" }), "x-jejakdana": "1", ...headers },
      body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new UserFacingError("Server panel tidak bisa dihubungi. Periksa koneksi internet lalu coba lagi.");
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* respons bukan JSON */
  }
  if (!res.ok) {
    const e = new UserFacingError(data?.error || (res.status === 404 ? "Layanan panel belum tersedia di server ini." : `Permintaan gagal (kode ${res.status}).`));
    e.status = res.status;
    throw e;
  }
  return data;
}

/** { user, hasAdmin } atau { user: null, unavailable: true } bila API tidak ada. */
export async function getSession({ force = false } = {}) {
  if (cached && !force) return cached;
  try {
    cached = await api("/api/auth/me");
  } catch (err) {
    cached = { user: null, hasAdmin: true, unavailable: true, error: err.message };
  }
  return cached;
}

export async function login(email, password, role) {
  const r = await api("/api/auth/login", { method: "POST", body: { email, password, role } });
  cached = { user: r.user, hasAdmin: true };
  return r.user;
}

export async function logout() {
  await api("/api/auth/logout", { method: "POST" }).catch(() => {});
  cached = { user: null, hasAdmin: true };
}

/** Aktivasi akun atau atur ulang password: wallet tertaut menandatangani pesan (gratis, tanpa transaksi). */
export async function claim({ role, email, password }) {
  if (!hasMetaMask()) throw new UserFacingError("Aktivasi butuh MetaMask berisi wallet yang ditautkan ke akun ini.");
  const w = walletState().account ? walletState() : await connectWallet();
  const wallet = ethers.getAddress(w.account);
  const issuedAt = new Date().toISOString();
  const message = `JejakDana\nAksi: aktivasi atau atur ulang akun ${role}\nEmail: ${email.trim().toLowerCase()}\nWallet: ${wallet}\nWaktu: ${issuedAt}`;
  const signature = await window.ethereum.request({ method: "personal_sign", params: [ethers.hexlify(ethers.toUtf8Bytes(message)), wallet] });
  const r = await api("/api/auth/claim", { method: "POST", body: { role, email, password, wallet, issuedAt, signature } });
  cached = { user: r.user, hasAdmin: true };
  return r.user;
}

export const sameAddress = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
