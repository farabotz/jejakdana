// Penjaga halaman panel: memastikan wallet terhubung dan punya peran yang dibutuhkan.
import { connectWallet, switchNetwork, isWrongNetwork, explainError, sendTx, getConfig, hasMetaMask } from "../chain.js";
import { html, mount, toast } from "./components.js";

/**
 * @returns {boolean} true jika halaman boleh dirender; false jika sudah menampilkan pesan penjaga.
 */
export function gate(ctx, { title, allowed, needText, target }) {
  const w = ctx.wallet;
  const box = target || ctx.main;
  const head = (t) => (target ? html`<h2>${t}</h2>` : html`<h1>${t}</h1>`);
  if (!w.account) {
    mount(
      box,
      html`${head(title)}
        <div class="state state-empty">
          <p class="state-title">Hubungkan wallet untuk membuka panel ini</p>
          <p>${needText}</p>
          ${hasMetaMask()
            ? html`<button class="btn btn-forest" type="button" data-gate="connect">Hubungkan MetaMask</button>`
            : html`<p>MetaMask belum terpasang di browser ini. <a href="https://metamask.io/download/" target="_blank" rel="noopener">Pasang MetaMask</a>, lalu muat ulang halaman.</p>`}
        </div>`
    );
    box.querySelector("[data-gate=connect]")?.addEventListener("click", async () => {
      try {
        await connectWallet();
        if (isWrongNetwork()) await switchNetwork();
      } catch (err) {
        toast(explainError(err), "error");
      }
    });
    return false;
  }
  if (isWrongNetwork()) {
    mount(
      box,
      html`${head(title)}
        <div class="state state-error" role="alert">
          <p class="state-title">MetaMask terhubung ke jaringan lain</p>
          <p>Aplikasi ini memakai ${getConfig().networkLabel} (chainId ${getConfig().chainId}).</p>
          <button class="btn" type="button" data-gate="switch">Pindah ke ${getConfig().networkLabel}</button>
        </div>`
    );
    box.querySelector("[data-gate=switch]").addEventListener("click", () => switchNetwork().catch((e) => toast(explainError(e), "error")));
    return false;
  }
  if (!allowed) {
    mount(
      box,
      html`${head(title)}
        <div class="state state-empty">
          <p class="state-title">Wallet ini tidak punya akses ke panel ini</p>
          <p>${needText}</p>
          <p class="mono">${w.account}</p>
        </div>`
    );
    return false;
  }
  return true;
}

/**
 * Menjalankan transaksi dari form/tombol dengan status yang jelas.
 * @param {HTMLButtonElement} button
 * @param {HTMLElement} statusEl
 * @param {(c) => Promise<any>} send
 * @param {string} successMsg
 */
export async function runTx(button, statusEl, send, successMsg) {
  button.disabled = true;
  statusEl.className = "form-status";
  try {
    await sendTx(send, {
      onStage: (stage) => {
        statusEl.textContent =
          stage === "wallet" ? "Konfirmasi transaksi di MetaMask…" : stage === "pending" ? "Transaksi terkirim, menunggu masuk blok…" : successMsg;
      },
    });
    toast(successMsg, "ok");
    return true;
  } catch (err) {
    statusEl.textContent = explainError(err);
    statusEl.classList.add("err");
    return false;
  } finally {
    button.disabled = false;
  }
}

export function fail(statusEl, message, focusEl) {
  statusEl.className = "form-status err";
  statusEl.textContent = message;
  focusEl?.focus();
}
