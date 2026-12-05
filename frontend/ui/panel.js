// Kerangka bersama panel admin dan pengelola: wajib masuk dengan akun yang sesuai, kepala panel, dan tombol keluar.
import { html, mount, toast } from "./components.js";
import { getSession, logout } from "../session.js";

/** Mengembalikan akun yang masuk bila perannya cocok. Bila belum masuk, pindah ke halaman masuk panel itu. */
export async function requireSession(ctx, role, title) {
  const s = await getSession({ force: true });
  if (!ctx.isCurrent()) return null;
  if (s.user?.role === role) return s.user;
  if (s.unavailable) {
    mount(
      ctx.main,
      html`<h1>${title}</h1>
        <div class="state state-error" role="alert">
          <p class="state-title">Layanan login belum tersedia</p>
          <p>${s.error}</p>
        </div>`
    );
    return null;
  }
  if (s.user) {
    mount(
      ctx.main,
      html`<h1>${title}</h1>
        <div class="state state-empty">
          <p class="state-title">Akun ini tidak punya akses ke panel ini</p>
          <p>Anda masuk sebagai <strong>${s.user.email}</strong> (${s.user.role}).
            <a href="#/${s.user.role}">Buka panel ${s.user.role}</a> atau <button class="btn btn-quiet" type="button" data-logout>Keluar</button></p>
        </div>`
    );
    bindLogout(ctx);
    return null;
  }
  location.replace(`#/${role}/masuk`);
  return null;
}

export const panelHead = (user, title, lede) => html`<header class="page-head panel-head">
  <div>
    <h1>${title}</h1>
    <p class="lede">${lede}</p>
  </div>
  <div class="account-box">
    <p>Masuk sebagai <strong>${user.email}</strong></p>
    <p class="hint">Wallet tertaut <span class="mono">${user.wallet}</span></p>
    <button class="btn btn-quiet" type="button" data-logout>Keluar</button>
  </div>
</header>`;

export function bindLogout(ctx) {
  ctx.main.querySelectorAll("[data-logout]").forEach((b) =>
    b.addEventListener("click", async () => {
      await logout();
      ctx.sessionChanged();
      toast("Anda sudah keluar dari panel.", "ok");
      location.hash = "#/";
    })
  );
}
