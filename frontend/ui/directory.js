// Hanya dua daftar publik yang boleh menggunakan salinan ini. Detail, peran,
// pengiriman dan verifikasi bukti selalu menggunakan pembacaan langsung.
import { getConfig } from "../chain.js";
import { loadCampaigns } from "../data.js";
import { html } from "./components.js";

const fields = ["createdAt", "donorCount", "totalDonated", "totalDisbursed"];
const dateFormat = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "long", timeStyle: "medium", timeZone: "Asia/Jakarta",
});

function save(key, campaigns) {
  try {
    const rows = campaigns.map((c) => {
      const row = { id: c.id, title: c.title, region: c.region };
      for (const k of fields) row[k] = String(c[k]);
      return row;
    });
    localStorage.setItem(key, JSON.stringify({ saved: Date.now(), rows }));
  } catch {
    // Penyimpanan privat atau penuh tidak boleh menghambat tampilan data terbaru.
  }
}

function restore(key) {
  try {
    const { saved, rows } = JSON.parse(localStorage.getItem(key));
    if (!Number.isSafeInteger(saved) || saved <= 0 || saved > Date.now() || !rows.length) return null;
    const campaigns = rows.map((row, id) => {
      if (row.id !== id || typeof row.title !== "string" || typeof row.region !== "string") throw new Error();
      const campaign = { id, title: row.title, region: row.region };
      for (const k of fields) {
        if (typeof row[k] !== "string" || !/^\d{1,78}$/.test(row[k])) throw new Error();
        campaign[k] = BigInt(row[k]);
      }
      if (campaign.createdAt > 8640000000000n || campaign.totalDisbursed > campaign.totalDonated) throw new Error();
      return campaign;
    });
    return { campaigns, saved };
  } catch {
    return null;
  }
}

export async function loadDirectory() {
  const { chainId, address } = getConfig();
  const key = `jejakdana:campaigns:v1:${chainId}:${address.toLowerCase()}`;
  try {
    const campaigns = await loadCampaigns();
    if (chainId === 11155111) save(key, campaigns);
    return { campaigns, saved: null };
  } catch (error) {
    const copy = chainId === 11155111 && restore(key);
    if (copy) return copy;
    throw error;
  }
}

export function snapshotNotice(saved) {
  return html`<div class="snapshot-notice" role="status">
    <div><strong>Sepolia belum terhubung. Data terakhir diperbarui ${dateFormat.format(saved)} WIB.</strong>
      <br>Anda bisa menelusuri salinan di perangkat ini. Muat data terbaru untuk berdonasi.</div>
    <button class="btn btn-quiet" type="button" data-action="retry">Coba lagi</button>
  </div>`;
}
