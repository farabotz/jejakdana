// Pembacaan data dari contract. Data utama diambil dari fungsi view (bukan event), supaya tidak
// terkena batas rentang eth_getLogs di RPC publik. Event hanya dipakai untuk mencari hash transaksi,
// dan itu pun per blok persis (blockNumber disimpan on-chain), bukan memindai dari deployBlock.
import { ethers } from "ethers";
import { reader, provider, contractInterface, getConfig } from "./chain.js";
import { safeUrl } from "./ui/components.js";
import { archivedTx } from "./sepolia-history.js";

const plain = (r) => (r && typeof r.toObject === "function" ? r.toObject() : r);

async function pMap(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export async function loadCampaigns() {
  const list = await reader().getAllCampaigns();
  return list.map((r, id) => ({ id, ...plain(r) }));
}

export async function loadCampaign(id) {
  const c = reader();
  const count = await c.campaignCount();
  if (BigInt(id) >= count) return null;
  return { id: Number(id), ...plain(await c.getCampaign(id)) };
}

export async function loadDonations(campaignId) {
  const c = reader();
  const total = Number(await c.donationCount(campaignId));
  const pageSize = 200;
  const pages = [];
  for (let offset = 0; offset < total; offset += pageSize) pages.push(offset);
  const chunks = await pMap(pages, 3, (offset) => c.getDonations(campaignId, offset, pageSize));
  return chunks.flat().map((r, index) => ({ index, campaignId: Number(campaignId), ...plain(r) }));
}

export async function loadCampaignDisbursements(campaignId) {
  const c = reader();
  const [ids, items] = await Promise.all([c.getCampaignDisbursementIds(campaignId), c.getCampaignDisbursements(campaignId)]);
  return items.map((r, i) => ({ id: Number(ids[i]), ...plain(r) }));
}

export async function loadRecipientDisbursements(account) {
  const c = reader();
  const [ids, items] = await Promise.all([c.getRecipientDisbursementIds(account), c.getRecipientDisbursements(account)]);
  return items.map((r, i) => ({ id: Number(ids[i]), ...plain(r) }));
}

/** Penyaluran terbaru lintas kampanye (untuk beranda). */
export async function loadLatestDisbursements(limit = 5) {
  const c = reader();
  const count = Number(await c.disbursementCount());
  const ids = [];
  for (let i = count - 1; i >= 0 && ids.length < limit; i--) ids.push(i);
  const items = await pMap(ids, 5, (id) => c.getDisbursement(id));
  return items.map((r, i) => ({ id: ids[i], ...plain(r) }));
}

export async function loadRecipient(account) {
  return { address: account, ...plain(await reader().getRecipient(account)) };
}

/** Semua penerima + total yang pernah diterima + jumlah konfirmasi. */
export async function loadRecipients({ withStats = false } = {}) {
  const c = reader();
  const addrs = await c.getRecipientList();
  return pMap([...addrs], 5, async (address) => {
    const info = { address, ...plain(await c.getRecipient(address)) };
    if (withStats) {
      const ds = await loadRecipientDisbursements(address);
      info.disbursements = ds;
      info.totalReceived = ds.reduce((a, d) => a + d.amount, 0n);
      info.confirmedCount = ds.filter((d) => d.confirmed).length;
    }
    return info;
  });
}

export async function recipientMap(addresses) {
  const unique = [...new Set(addresses)];
  const infos = await pMap(unique, 5, (a) => loadRecipient(a));
  return new Map(infos.map((r) => [r.address, r]));
}

export async function loadOwner() {
  return reader().owner();
}

/** Peran wallet yang terhubung: admin, pengelola kampanye mana saja, penerima. */
export async function loadRoles(account) {
  if (!account) return null;
  const [owner, campaigns, recipient, recipientIds] = await Promise.all([
    loadOwner(),
    loadCampaigns(),
    loadRecipient(account),
    reader().getRecipientDisbursementIds(account),
  ]);
  const lower = account.toLowerCase();
  return {
    account,
    isAdmin: owner.toLowerCase() === lower,
    managed: campaigns.filter((c) => c.manager.toLowerCase() === lower),
    isRecipient: recipient.verified || recipientIds.length > 0,
    recipient,
  };
}

// ------------------------------------------------------------------
// Pencarian hash transaksi lewat event (per blok)
// ------------------------------------------------------------------

const txCache = new Map();
const topicFor = (name) => contractInterface().getEvent(name).topicHash;
const uintTopic = (v) => ethers.zeroPadValue(ethers.toBeHex(v), 32);

async function logsAt(block, topics) {
  try {
    return await provider().getLogs({ address: getConfig().address, fromBlock: Number(block), toBlock: Number(block), topics });
  } catch {
    // Satu blok yang tidak tersedia tidak boleh menghilangkan tautan blok lain.
    return [];
  }
}

/** Mengembalikan Map index donasi -> hash tx. */
export async function donationTxHashes(campaignId, donations) {
  const result = new Map();
  const byBlock = new Map();
  for (const d of donations) {
    const key = `don:${campaignId}:${d.index}`;
    if (txCache.has(key)) result.set(d.index, txCache.get(key));
    else {
      const b = Number(d.blockNumber);
      if (!byBlock.has(b)) byBlock.set(b, []);
      byBlock.get(b).push(d);
    }
  }
  await pMap([...byBlock.entries()], 4, async ([block, items]) => {
    const archived = items.length === 1 && archivedTx(getConfig(), block, `don:${campaignId}`);
    if (archived) {
      result.set(items[0].index, archived);
      return;
    }
    const logs = await logsAt(block, [topicFor("DonationReceived"), uintTopic(campaignId)]);
    logs.sort((a, b) => a.index - b.index);
    // Urutan donasi di array = urutan eksekusi di blok, jadi dipasangkan berurutan.
    items.sort((a, b) => a.index - b.index);
    items.forEach((d, i) => {
      const hash = logs[i]?.transactionHash;
      if (hash) {
        txCache.set(`don:${campaignId}:${d.index}`, hash);
        result.set(d.index, hash);
      }
    });
  });
  return result;
}

/** Mengembalikan Map id penyaluran -> { disburseTx, confirmTx }. */
export async function disbursementTxHashes(disbursements) {
  const result = new Map();
  await pMap(disbursements, 4, async (d) => {
    const key = `dis:${d.id}`;
    const cached = txCache.get(key) || {};
    cached.disburseTx ||= archivedTx(getConfig(), d.blockNumber, key);
    if (d.confirmed) cached.confirmTx ||= archivedTx(getConfig(), d.confirmedBlock, `conf:${d.id}`);
    if (!cached.disburseTx) {
      const logs = await logsAt(d.blockNumber, [topicFor("FundsDisbursed"), uintTopic(d.id)]);
      cached.disburseTx = logs[0]?.transactionHash;
    }
    if (d.confirmed && !cached.confirmTx) {
      const logs = await logsAt(d.confirmedBlock, [topicFor("ReceiptConfirmed"), uintTopic(d.id)]);
      cached.confirmTx = logs[0]?.transactionHash;
    }
    txCache.set(key, cached);
    result.set(d.id, cached);
  });
  return result;
}

// ------------------------------------------------------------------
// Metadata kampanye (off-chain) + verifikasi hash
// ------------------------------------------------------------------

const metaCache = new Map();

/** Mengambil metadata JSON kampanye dan membandingkan keccak256-nya dengan metadataHash on-chain. */
export async function loadMetadata(campaign) {
  const url = safeUrl(campaign.metadataURI);
  if (!url) return null;
  const key = url + "|" + campaign.metadataHash;
  if (metaCache.has(key)) return metaCache.get(key);
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const hash = ethers.keccak256(bytes);
    let json = null;
    try {
      json = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      json = null;
    }
    const hasHash = campaign.metadataHash !== ethers.ZeroHash;
    const meta = {
      url,
      description: typeof json?.description === "string" ? json.description : null,
      needs: Array.isArray(json?.needs) ? json.needs.filter((n) => typeof n === "string") : [],
      hashStatus: hasHash ? (hash === campaign.metadataHash ? "match" : "mismatch") : "none",
    };
    if (meta.hashStatus === "match") metaCache.set(key, meta);
    return meta;
  } catch {
    return null;
  }
}
