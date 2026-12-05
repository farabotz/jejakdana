// Halaman masuk panel: #/admin/masuk dan #/pengelola/masuk. Dua pintu terpisah: akun pengelola tidak bisa
// masuk lewat pintu admin, dan sebaliknya. Aktivasi akun dan atur ulang password memakai tanda tangan wallet.
import { html, mount, toast } from "./components.js";
import { getSession, login, claim } from "../session.js";
import { explainError } from "../chain.js";

const LABEL = { admin: "admin", pengelola: "pengelola" };

export async function render(ctx) {
  const role = ctx.params[0];
  const other = role === "admin" ? "pengelola" : "admin";
  const s = await getSession({ force: true });
  if (!ctx.isCurrent()) return;
  if (s.user?.role === role) {
    location.hash = `#/${role}`;
    return;
  }
  const firstAdmin = role === "admin" && s.hasAdmin === false;

  mount(
    ctx.main,
    html`
      <header class="page-head">
        <h1>Masuk panel ${LABEL[role]}</h1>
        <p class="lede">${role === "admin"
          ? "Untuk admin yang membuat kampanye, memverifikasi penerima, mengelola akun pengelola, dan mengunggah foto lokasi."
          : "Untuk pengelola kampanye yang menyalurkan dana dan mengunggah foto lokasi kampanyenya."}
          Donatur tidak perlu masuk: donasi cukup lewat MetaMask di halaman kampanye.</p>
      </header>

      ${s.unavailable
        ? html`<div class="state state-error" role="alert">
            <p class="state-title">Layanan login belum tersedia</p>
            <p>${s.error} Halaman publik dan donasi tetap bisa dipakai.</p>
          </div>`
        : html`
          ${s.user
            ? html`<div class="notice"><p>Anda sedang masuk sebagai <strong>${s.user.email}</strong> (${s.user.role}). Akun itu tidak bisa membuka panel ${LABEL[role]}.
                <a href="#/${s.user.role}">Buka panel ${s.user.role}</a>.</p></div>`
            : ""}
          <div class="panel-grid auth-grid">
            ${firstAdmin
              ? ""
              : html`<section class="panel" aria-labelledby="login-title">
                  <h2 id="login-title">Masuk dengan email</h2>
                  <form class="form" id="login-form" novalidate>
                    <div class="field"><label for="l-email">Email</label><input id="l-email" name="email" type="email" autocomplete="username" required></div>
                    <div class="field"><label for="l-pass">Password</label><input id="l-pass" name="password" type="password" autocomplete="current-password" required></div>
                    <button class="btn btn-forest" type="submit">Masuk ke panel ${LABEL[role]}</button>
                    <p class="form-status" aria-live="polite"></p>
                  </form>
                </section>`}

            <section class="panel" aria-labelledby="claim-title">
              <h2 id="claim-title">${firstAdmin ? "Buat akun admin pertama" : "Aktifkan akun atau atur ulang password"}</h2>
              <p class="hint">${firstAdmin
                ? "Belum ada akun admin. Akun admin pertama hanya bisa dibuat oleh wallet pemilik contract. MetaMask akan meminta Anda menandatangani pesan; ini gratis dan bukan transaksi."
                : role === "admin"
                  ? "Lupa password? Tanda tangani pesan dengan wallet admin yang tertaut ke akun ini. Gratis, bukan transaksi."
                  : "Akun pengelola dibuat oleh admin dan ditautkan ke wallet Anda. Aktifkan atau atur ulang password dengan menandatangani pesan dari wallet itu. Gratis, bukan transaksi."}</p>
              <form class="form" id="claim-form" novalidate>
                <div class="field"><label for="c-email">Email</label><input id="c-email" name="email" type="email" autocomplete="username" required></div>
                <div class="field">
                  <label for="c-pass">Password baru</label>
                  <input id="c-pass" name="password" type="password" autocomplete="new-password" minlength="10" required aria-describedby="c-pass-hint">
                  <span class="hint" id="c-pass-hint">Minimal 10 karakter.</span>
                </div>
                <div class="field"><label for="c-pass2">Ulangi password baru</label><input id="c-pass2" name="password2" type="password" autocomplete="new-password" required></div>
                <button class="btn ${firstAdmin ? "btn-forest" : "btn-quiet"}" type="submit">Tanda tangani dengan MetaMask lalu simpan</button>
                <p class="form-status" aria-live="polite"></p>
              </form>
            </section>
          </div>`}

      <p class="crumb">Bukan ${LABEL[role]}? <a href="#/${other}/masuk">Masuk panel ${LABEL[other]}</a> · <a href="#/">Kembali ke kampanye</a></p>
    `
  );

  const done = (user) => {
    ctx.sessionChanged();
    toast(`Masuk sebagai ${user.email}.`, "ok");
    location.hash = `#/${user.role}`;
  };
  const fail = (status, msg, field) => {
    status.textContent = msg;
    status.className = "form-status err";
    field?.focus();
  };

  const lf = ctx.main.querySelector("#login-form");
  lf?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const st = lf.querySelector(".form-status");
    const email = lf.elements.email.value.trim();
    const pass = lf.elements.password.value;
    if (!email) return fail(st, "Email wajib diisi.", lf.elements.email);
    if (!pass) return fail(st, "Password wajib diisi.", lf.elements.password);
    const btn = lf.querySelector("button");
    btn.disabled = true;
    st.className = "form-status";
    st.textContent = "Memeriksa…";
    try {
      done(await login(email, pass, role));
    } catch (err) {
      fail(st, explainError(err));
      lf.elements.password.value = "";
    } finally {
      btn.disabled = false;
    }
  });

  const cf = ctx.main.querySelector("#claim-form");
  cf?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const st = cf.querySelector(".form-status");
    const el = cf.elements;
    if (!/^\S+@\S+\.\S+$/.test(el.email.value.trim())) return fail(st, "Format email tidak valid.", el.email);
    if (el.password.value.length < 10) return fail(st, "Password minimal 10 karakter.", el.password);
    if (el.password.value !== el.password2.value) return fail(st, "Kedua password tidak sama.", el.password2);
    const btn = cf.querySelector("button");
    btn.disabled = true;
    st.className = "form-status";
    st.textContent = "Tanda tangani pesan di MetaMask…";
    try {
      done(await claim({ role, email: el.email.value.trim(), password: el.password.value }));
    } catch (err) {
      fail(st, explainError(err));
    } finally {
      btn.disabled = false;
    }
  });
}
