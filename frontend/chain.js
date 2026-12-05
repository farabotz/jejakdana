// Lapisan koneksi blockchain: provider baca (RPC publik, tanpa wallet), wallet MetaMask, dan pesan error.
import { ethers } from "ethers";

let config = null;
let readProvider = null;
let readContract = null;
let iface = null;

const wallet = { browserProvider: null, signer: null, account: null, chainId: null };
const listeners = new Set();

export function initChain(cfg) {
  config = cfg;
  iface = new ethers.Interface(cfg.abi);
  readProvider = new ethers.JsonRpcProvider(cfg.rpcUrl, cfg.chainId, { staticNetwork: true, batchMaxCount: 20 });
  readContract = new ethers.Contract(cfg.address, cfg.abi, readProvider);
  attachWalletEvents();
}

export const getConfig = () => config;
export const reader = () => readContract;
export const provider = () => readProvider;
export const contractInterface = () => iface;
export const walletState = () => ({ ...wallet });
export const hasMetaMask = () => typeof window !== "undefined" && !!window.ethereum;

export function onWalletChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit() {
  for (const fn of listeners) fn(walletState());
}

// ------------------------------------------------------------------
// Wallet
// ------------------------------------------------------------------

export async function connectWallet() {
  if (!hasMetaMask()) {
    throw new UserFacingError("MetaMask belum terpasang. Pasang ekstensi MetaMask lalu muat ulang halaman ini.");
  }
  const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
  await refreshWallet(accounts);
  return walletState();
}

/** Memulihkan koneksi jika wallet sudah pernah diizinkan (tanpa memunculkan pop-up). */
export async function restoreWallet() {
  if (!hasMetaMask()) return walletState();
  try {
    const accounts = await window.ethereum.request({ method: "eth_accounts" });
    if (accounts.length) await refreshWallet(accounts);
  } catch {
    /* wallet tidak merespons: tetap mode publik */
  }
  return walletState();
}

export function disconnectWallet() {
  Object.assign(wallet, { browserProvider: null, signer: null, account: null, chainId: null });
  emit();
}

async function refreshWallet(accounts) {
  if (!accounts || !accounts.length) {
    disconnectWallet();
    return;
  }
  wallet.browserProvider = new ethers.BrowserProvider(window.ethereum, "any");
  wallet.account = ethers.getAddress(accounts[0]);
  wallet.chainId = Number(await window.ethereum.request({ method: "eth_chainId" }));
  wallet.signer = await wallet.browserProvider.getSigner(wallet.account);
  emit();
}

function attachWalletEvents() {
  if (!hasMetaMask() || !window.ethereum.on) return;
  window.ethereum.on("accountsChanged", (accounts) => {
    refreshWallet(accounts).catch(() => disconnectWallet());
  });
  window.ethereum.on("chainChanged", (chainIdHex) => {
    wallet.chainId = Number(chainIdHex);
    if (wallet.account) {
      wallet.browserProvider = new ethers.BrowserProvider(window.ethereum, "any");
      wallet.browserProvider
        .getSigner(wallet.account)
        .then((s) => {
          wallet.signer = s;
          emit();
        })
        .catch(() => disconnectWallet());
    } else {
      emit();
    }
  });
}

export const isWrongNetwork = () => wallet.account && wallet.chainId !== config.chainId;

/** Meminta MetaMask pindah ke jaringan aplikasi; menambahkannya jika belum ada. */
export async function switchNetwork() {
  const chainIdHex = ethers.toQuantity(config.chainId);
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainIdHex }] });
  } catch (err) {
    const code = err?.code ?? err?.data?.originalError?.code;
    if (code !== 4902) throw err;
    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: chainIdHex,
          chainName: config.networkLabel,
          rpcUrls: [config.rpcUrl],
          nativeCurrency: { name: config.chainId === 11155111 ? "Sepolia Ether" : "Ether", symbol: "ETH", decimals: 18 },
          blockExplorerUrls: config.explorerUrl ? [config.explorerUrl] : undefined,
        },
      ],
    });
  }
  wallet.chainId = Number(await window.ethereum.request({ method: "eth_chainId" }));
  emit();
}

/** Contract dengan signer, setelah memastikan wallet terhubung di jaringan yang benar. */
export async function writer() {
  if (!wallet.account) await connectWallet();
  if (isWrongNetwork()) await switchNetwork();
  if (isWrongNetwork()) throw new UserFacingError(`Pindahkan MetaMask ke jaringan ${config.networkLabel} dulu.`);
  return new ethers.Contract(config.address, config.abi, wallet.signer);
}

/**
 * Mengirim transaksi dan melaporkan tahapnya.
 * @param {(c: ethers.Contract) => Promise<ethers.TransactionResponse>} send
 * @param {{ onStage?: (stage: 'wallet'|'pending'|'done', info?: any) => void }} hooks
 */
export async function sendTx(send, { onStage } = {}) {
  const c = await writer();
  onStage?.("wallet");
  const tx = await send(c);
  onStage?.("pending", { hash: tx.hash });
  const receipt = await tx.wait();
  if (!receipt || receipt.status !== 1) throw new UserFacingError("Transaksi gagal di jaringan.");
  // Tunggu RPC baca melihat blok yang sama, agar data yang dimuat ulang sudah terbaru.
  for (let i = 0; i < 10; i++) {
    if ((await readProvider.getBlockNumber()) >= receipt.blockNumber) break;
    await new Promise((r) => setTimeout(r, 800));
  }
  onStage?.("done", { hash: tx.hash, receipt });
  return receipt;
}

// ------------------------------------------------------------------
// Explorer
// ------------------------------------------------------------------

export const txUrl = (hash) => (config.explorerUrl && hash ? `${config.explorerUrl}/tx/${hash}` : null);
export const addressUrl = (addr) => (config.explorerUrl && addr ? `${config.explorerUrl}/address/${addr}` : null);

// ------------------------------------------------------------------
// Pesan error dalam Bahasa Indonesia
// ------------------------------------------------------------------

export class UserFacingError extends Error {}

const FIELD_LABELS = {
  title: "judul",
  region: "wilayah",
  name: "nama",
  purpose: "tujuan penyaluran",
  proofURI: "link bukti",
  proofHash: "hash bukti",
};

function revertMessage(name, args) {
  const eth = (v) => `${ethers.formatEther(v)} ETH`;
  switch (name) {
    case "CampaignNotFound":
      return "Kampanye tidak ditemukan.";
    case "CampaignClosed":
      return "Kampanye ini sudah ditutup dan tidak menerima donasi baru.";
    case "NotManager":
      return "Wallet ini bukan pengelola kampanye tersebut.";
    case "RecipientNotVerified":
      return "Alamat penerima belum diverifikasi admin, atau verifikasinya sudah dicabut.";
    case "InsufficientBalance":
      return `Nominal melebihi sisa dana kampanye. Sisa saat ini ${eth(args[2])}.`;
    case "DisbursementNotFound":
      return "Data penyaluran tidak ditemukan.";
    case "AlreadyConfirmed":
      return "Penyaluran ini sudah dikonfirmasi sebelumnya.";
    case "NotRecipient":
      return "Hanya penerima dari penyaluran ini yang bisa mengonfirmasi.";
    case "EmptyField":
      return `Kolom ${FIELD_LABELS[args[0]] || args[0]} wajib diisi.`;
    case "ZeroAmount":
      return "Nominal harus lebih dari 0.";
    case "ZeroAddress":
      return "Alamat tidak boleh alamat nol.";
    case "MessageTooLong":
      return `Pesan terlalu panjang (${args[0]} byte). Maksimal ${args[1]} byte.`;
    case "TransferFailed":
      return "Transfer ke alamat penerima gagal karena alamat itu menolak ETH. Tidak ada dana yang berpindah.";
    case "RenounceDisabled":
      return "Pelepasan admin dimatikan pada contract ini.";
    case "OwnableUnauthorizedAccount":
      return "Hanya admin yang boleh melakukan aksi ini.";
    case "ReentrancyGuardReentrantCall":
      return "Pemanggilan ulang (reentrancy) ditolak contract.";
    default:
      return null;
  }
}

/** Mencari data revert di dalam objek error yang bersarang (bentuknya berbeda antar wallet/RPC). */
function findRevertData(err, depth = 0) {
  if (!err || depth > 6) return null;
  if (typeof err === "string") return /^0x[0-9a-fA-F]{8,}$/.test(err) ? err : null;
  if (typeof err !== "object") return null;
  for (const key of ["data", "error", "info", "originalError", "cause", "value"]) {
    const found = findRevertData(err[key], depth + 1);
    if (found) return found;
  }
  return null;
}

export function explainError(err) {
  if (err instanceof UserFacingError) return err.message;
  if (err?.code === "ACTION_REJECTED" || err?.code === 4001 || err?.info?.error?.code === 4001) {
    return "Permintaan dibatalkan di MetaMask. Tidak ada transaksi yang dikirim.";
  }
  if (err?.revert?.name) {
    const msg = revertMessage(err.revert.name, err.revert.args || []);
    if (msg) return msg;
  }
  const data = findRevertData(err);
  if (data && iface) {
    try {
      const parsed = iface.parseError(data);
      const msg = parsed && revertMessage(parsed.name, parsed.args);
      if (msg) return msg;
    } catch {
      /* bukan custom error yang dikenal */
    }
  }
  if (err?.code === "INSUFFICIENT_FUNDS" || /insufficient funds/i.test(err?.message || "")) {
    return "Saldo ETH di wallet tidak cukup untuk nominal ditambah biaya gas.";
  }
  if (err?.code === -32002) return "MetaMask sedang menunggu persetujuan lain. Buka MetaMask untuk melanjutkan.";
  if (err?.code === "NETWORK_ERROR" || err?.code === "SERVER_ERROR" || /failed to fetch/i.test(err?.message || "")) {
    return "Tidak bisa menghubungi jaringan blockchain. Periksa koneksi internet atau node lokal, lalu coba lagi.";
  }
  if (err?.code === "CALL_EXCEPTION") return "Transaksi ditolak contract. Periksa kembali isian dan peran wallet Anda.";
  return err?.shortMessage || err?.message || "Terjadi kesalahan yang tidak dikenal.";
}
