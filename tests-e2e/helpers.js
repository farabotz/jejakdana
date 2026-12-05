const { test: base, expect } = require("@playwright/test");
const { ethers } = require("ethers");
const path = require("node:path");
const data = require("../scripts/seed-data");

const MNEMONIC = "test test test test test test test test test test test junk";
const account = (i) => ethers.HDNodeWallet.fromPhrase(MNEMONIC, undefined, `m/44'/60'/0'/0/${i}`).address;

/** Format yang sama dengan UI: koma desimal, tanpa ",0". */
const eth = (wei) => `${ethers.formatEther(wei).replace(/\.0$/, "").replace(".", ",")} ETH`;

const expected = data.expectedSummary(ethers.parseEther);
const BUKTI = (f) => path.join(__dirname, "..", "frontend", "bukti", f);

/**
 * Wallet tiruan EIP-1193 untuk uji otomatis: meneruskan RPC ke node Hardhat, yang menandatangani
 * eth_sendTransaction untuk akun bawaan yang tidak terkunci. Pengganti MetaMask HANYA di test.
 */
function mockWalletScript({ address, reject = false }) {
  const rpc = async (method, params = []) => {
    const res = await fetch("http://127.0.0.1:8545", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
    });
    const j = await res.json();
    if (j.error) {
      const e = new Error(j.error.message);
      e.code = j.error.code;
      e.data = j.error.data;
      throw e;
    }
    return j.result;
  };
  window.ethereum = {
    isMetaMask: true,
    async request({ method, params }) {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [address];
      if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") return null;
      if (reject && method === "eth_sendTransaction") {
        const e = new Error("User rejected the request.");
        e.code = 4001;
        throw e;
      }
      return rpc(method, params);
    },
    on() {},
    removeListener() {},
  };
}

// Test tidak boleh bergantung pada jaringan ke CDN: URL ethers yang dipin di app.html
// dilayani dari node_modules (versi yang sama, 6.17.0). Situs produksi tetap memakai CDN.
const ETHERS_CDN = "https://cdn.jsdelivr.net/npm/ethers@6.17.0/dist/ethers.min.js";
const ETHERS_LOCAL = path.join(__dirname, "..", "node_modules", "ethers", "dist", "ethers.min.js");
async function routeEthers(page) {
  await page.route(ETHERS_CDN, (route) => route.fulfill({ path: ETHERS_LOCAL, contentType: "application/javascript" }));
}

/** Fixture: gagal jika ada error console atau error halaman. */
const test = base.extend({
  page: async ({ page }, use) => {
    await routeEthers(page);
    const errors = [];
    // Penolakan login/otorisasi (401/403) sengaja diuji; browser mencatatnya sebagai error jaringan.
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      if (/Failed to load resource: the server responded with a status of 40[13]/.test(m.text()) && /\/api\//.test(m.location()?.url || "")) return;
      errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await use(page);
    expect(errors, "tidak boleh ada error di console").toEqual([]);
  },
});

async function asWallet(page, index, { reject = false } = {}) {
  await routeEthers(page);
  await page.addInitScript(mockWalletScript, { address: account(index), reject });
}

/** Contract dengan signer akun Hardhat, untuk mengubah state chain dari dalam test. */
function chainAs(index) {
  const fs = require("node:fs");
  const src = fs.readFileSync(path.join(__dirname, "..", "frontend", "config.js"), "utf8");
  const cfg = JSON.parse(src.slice(src.indexOf("{"), src.lastIndexOf("}") + 1));
  const provider = new ethers.JsonRpcProvider("http://127.0.0.1:8545");
  return provider.getSigner(index).then((s) => new ethers.Contract(cfg.address, cfg.abi, s));
}

const { ACCOUNTS } = require("./accounts");

/** Masuk lewat halaman masuk panel (email + password). */
async function loginAs(page, key) {
  const a = ACCOUNTS[key];
  await page.goto(`/app.html#/${a.role}/masuk`);
  const form = page.locator("#login-form");
  await form.getByLabel("Email").fill(a.email);
  await form.getByLabel("Password").fill(a.password);
  await form.getByRole("button", { name: /Masuk ke panel/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(a.role === "admin" ? "Panel admin" : "Panel pengelola");
}

// PNG 8x8 yang valid, untuk uji unggah foto.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4EaWBFTEMLQkAZKhSgU2VHoYAAAAASUVORK5CYII=", "base64");

module.exports = { test, expect, account, eth, expected, data, BUKTI, asWallet, chainAs, loginAs, ACCOUNTS, PNG };
