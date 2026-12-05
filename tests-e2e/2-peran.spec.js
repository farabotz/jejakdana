// Alur lengkap 4 peran dengan wallet tiruan (pengganti MetaMask untuk otomasi):
// admin daftarkan penerima -> donatur donasi -> pengelola salurkan + bukti -> penerima konfirmasi -> publik verifikasi bukti.
const { test, expect, account, asWallet, BUKTI, chainAs, loginAs, ACCOUNTS, PNG } = require("./helpers");

test.describe.configure({ mode: "serial" });

const NEW_RECIPIENT = 13; // akun Hardhat #13
const NEW_DONOR = 14; // akun Hardhat #14
const KALTENG_MANAGER = 2;

test("login panel: password salah ditolak, akun pengelola tidak bisa masuk panel admin", async ({ page }) => {
  await page.goto("/app.html#/admin/masuk");
  const form = page.locator("#login-form");
  await form.getByLabel("Email").fill(ACCOUNTS.admin.email);
  await form.getByLabel("Password").fill("password-salah-sekali");
  await form.getByRole("button", { name: "Masuk ke panel admin" }).click();
  await expect(form.locator(".form-status")).toContainText("Email atau password salah");
  await form.getByLabel("Email").fill(ACCOUNTS.kalteng.email);
  await form.getByLabel("Password").fill(ACCOUNTS.kalteng.password);
  await form.getByRole("button", { name: "Masuk ke panel admin" }).click();
  await expect(form.locator(".form-status")).toContainText("Email atau password salah");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Masuk panel admin");
});

test("admin: wallet lain tidak bisa transaksi, admin mendaftarkan penerima baru", async ({ browser }) => {
  const stranger = await browser.newPage();
  await asWallet(stranger, NEW_DONOR);
  await loginAs(stranger, "admin");
  await expect(stranger.getByText("Wallet ini tidak punya akses ke panel ini")).toBeVisible();
  await stranger.close();

  const page = await browser.newPage();
  await asWallet(page, 0);
  await loginAs(page, "admin");
  await expect(page.getByRole("link", { name: "Panel admin" })).toBeVisible();

  const form = page.locator("#recipient-form");
  await form.getByRole("button", { name: "Daftarkan dan verifikasi" }).click();
  await expect(form.locator(".form-status")).toHaveText("Alamat wallet penerima tidak valid.");

  await form.getByLabel("Alamat wallet penerima").fill(account(NEW_RECIPIENT));
  await form.getByLabel("Nama").fill("Posko Uji Desa Tumbang Nusa");
  await form.getByLabel("Peran").selectOption({ label: "Posko" });
  await form.getByLabel("Wilayah").fill("Pulang Pisau, Kalimantan Tengah");
  await form.getByRole("button", { name: "Daftarkan dan verifikasi" }).click();
  await expect(page.locator(".admin-row").filter({ hasText: "Posko Uji Desa Tumbang Nusa" })).toContainText("Terverifikasi");
  await page.close();
});

test("donatur: validasi nominal, lalu donasi 0,5 ETH ke Kalteng", async ({ browser }) => {
  const page = await browser.newPage();
  await asWallet(page, NEW_DONOR);
  await page.goto("/app.html#/kampanye/1");
  const before = await page.getByTestId("stat-donated").textContent();
  expect(before).toBe("1,85 ETH");

  const form = page.locator("#donate-form");
  await form.getByRole("button", { name: "Kirim donasi lewat MetaMask" }).click();
  await expect(form.locator(".form-status")).toContainText("Isi nominal lebih dari 0");

  await form.getByLabel("Nominal (ETH)").fill("0,5");
  await form.getByLabel("Pesan untuk penyintas (opsional)").fill("Semoga pompa air cukup untuk semua desa");
  await form.getByRole("button", { name: "Kirim donasi lewat MetaMask" }).click();
  await expect(page.getByTestId("stat-donated")).toHaveText("2,35 ETH");
  await expect(page.getByTestId("donations-table")).toContainText("Semoga pompa air cukup untuk semua desa");
  await page.close();
});

test("pengelola: nominal melebihi sisa ditolak, penyaluran dengan bukti berhasil", async ({ browser }) => {
  const page = await browser.newPage();
  await asWallet(page, KALTENG_MANAGER);
  await loginAs(page, "kalteng");

  const form = page.locator("#disburse-form");
  await form.getByLabel("Kampanye").selectOption("1");
  await form.getByLabel("Penerima terverifikasi").selectOption(account(NEW_RECIPIENT));
  await form.getByLabel("Nominal (ETH)").fill("50");
  await form.getByLabel("Tujuan penyaluran").fill("Sewa pompa tambahan untuk Desa Tumbang Nusa");
  await form.getByLabel(/Link file bukti/).fill("bukti/sewa-pompa-pemadaman-kalteng.txt");
  await form.getByRole("button", { name: "Salurkan dana" }).click();
  await expect(form.locator(".form-status")).toContainText("Nominal melebihi sisa dana");

  await form.getByLabel("Nominal (ETH)").fill("0,3");
  await form.getByRole("button", { name: "Salurkan dana" }).click();
  await expect(form.locator(".form-status")).toContainText("Pilih file bukti");

  await form.getByLabel(/File bukti/).setInputFiles(BUKTI("sewa-pompa-pemadaman-kalteng.txt"));
  await expect(form.locator("#d-hash")).toContainText("keccak256");
  await form.getByRole("button", { name: "Salurkan dana" }).click();
  await expect(page.locator(".toast-ok", { hasText: "0,3 ETH disalurkan" })).toBeVisible();
  await page.close();
});

test("penerima: konfirmasi penerimaan dari wallet sendiri", async ({ browser }) => {
  const page = await browser.newPage();
  await asWallet(page, NEW_RECIPIENT);
  await page.goto("/app.html#/penerima-saya");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Panel penerima");
  const item = page.getByTestId("my-disbursement").first();
  await expect(item).toContainText("Menunggu konfirmasi");
  await item.getByLabel("Catatan penerimaan (opsional)").fill("Pompa tiba sore hari, langsung dipakai");
  await item.getByRole("button", { name: "Konfirmasi dana sudah diterima" }).click();
  await expect(page.getByTestId("my-disbursement").first()).toContainText("Dikonfirmasi penerima");
  await page.close();
});

test("publik: penyaluran baru tampil terkonfirmasi dan buktinya cocok", async ({ page }) => {
  await page.goto("/app.html#/kampanye/1");
  await expect(page.getByTestId("stat-disbursed")).toHaveText("1,3 ETH");
  const item = page.getByTestId("disbursement").filter({ hasText: "Posko Uji Desa Tumbang Nusa" });
  await expect(item).toContainText("Dikonfirmasi penerima");
  await expect(item).toContainText("Pompa tiba sore hari, langsung dipakai");
  await item.getByText("Verifikasi bukti").click();
  await item.locator("input[type=file]").setInputFiles(BUKTI("sewa-pompa-pemadaman-kalteng.txt"));
  await expect(item.locator(".verify-result")).toContainText("Cocok ✓");
});

test("error: transaksi yang ditolak di wallet tampil sebagai pesan jelas", async ({ browser }) => {
  const page = await browser.newPage();
  await asWallet(page, NEW_DONOR, { reject: true });
  await page.goto("/app.html#/kampanye/0");
  const form = page.locator("#donate-form");
  await form.getByLabel("Nominal (ETH)").fill("0,1");
  await form.getByRole("button", { name: "Kirim donasi lewat MetaMask" }).click();
  await expect(form.locator(".form-status")).toHaveText("Permintaan dibatalkan di MetaMask. Tidak ada transaksi yang dikirim.");
  await expect(page.getByTestId("stat-donated")).toHaveText("3,1 ETH");
  await page.close();
});

test("error: custom error contract diterjemahkan (penerima dicabut saat form terbuka)", async ({ browser }) => {
  const page = await browser.newPage();
  await asWallet(page, KALTENG_MANAGER);
  await loginAs(page, "kalteng");
  const form = page.locator("#disburse-form");
  await form.getByLabel("Kampanye").selectOption("1");
  await form.getByLabel("Penerima terverifikasi").selectOption(account(NEW_RECIPIENT));

  // Admin mencabut verifikasi setelah form dimuat: validasi front-end lolos, contract yang menolak.
  const admin = await chainAs(0);
  await (await admin.revokeRecipient(account(NEW_RECIPIENT))).wait();

  await form.getByLabel("Nominal (ETH)").fill("0,1");
  await form.getByLabel("Tujuan penyaluran").fill("Uji penolakan");
  await form.getByLabel(/Link file bukti/).fill("bukti/sewa-pompa-pemadaman-kalteng.txt");
  await form.getByLabel(/File bukti/).setInputFiles(BUKTI("sewa-pompa-pemadaman-kalteng.txt"));
  await form.getByRole("button", { name: "Salurkan dana" }).click();
  await expect(form.locator(".form-status")).toHaveText("Alamat penerima belum diverifikasi admin, atau verifikasinya sudah dicabut.");
  await page.close();
});

test("pengelola: unggah foto lokasi tanpa MetaMask, foto tampil di halaman kampanye publik", async ({ browser }) => {
  const page = await browser.newPage();
  await loginAs(page, "kalteng");
  const form = page.locator("#photo-form");
  await expect(form.getByLabel("Kampanye").locator("option")).toHaveCount(4);
  await form.getByLabel("Kampanye").selectOption("1");
  await form.getByRole("button", { name: "Unggah foto" }).click();
  await expect(form.locator(".form-status")).toHaveText("Pilih file foto.");
  await form.getByLabel(/File foto/).setInputFiles({ name: "lokasi.png", mimeType: "image/png", buffer: PNG });
  await form.getByLabel("Keterangan").fill("Pembasahan lahan gambut di Desa Garantung");
  await form.getByLabel(/Lokasi/).fill("Pulang Pisau");
  await form.getByRole("button", { name: "Unggah foto" }).click();
  await expect(form.locator(".form-status")).toHaveText("Foto terunggah dan tampil di halaman kampanye.");
  await page.close();

  const pub = await browser.newPage();
  await pub.goto("/app.html#/kampanye/1");
  const fig = pub.locator(".photo-grid .photo").first();
  await expect(fig).toContainText("Pembasahan lahan gambut di Desa Garantung");
  await expect(fig).toContainText("Pulang Pisau");
  await expect(fig.locator("img")).toHaveJSProperty("complete", true);
  await pub.goto("/app.html#/kampanye/0");
  await expect(pub.getByText("Belum ada foto lokasi")).toBeVisible();
  await pub.close();
});

test("admin mendaftarkan akun pengelola, pengelola mengaktifkannya dengan tanda tangan wallet", async ({ browser }) => {
  const NEW_MANAGER = 15;
  const admin = await browser.newPage();
  await loginAs(admin, "admin");
  const af = admin.locator("#account-form");
  await af.getByLabel("Email pengelola").fill("baru@uji.local");
  await af.getByLabel("Wallet pengelola").fill(account(NEW_MANAGER));
  await af.getByRole("button", { name: "Daftarkan akun pengelola" }).click();
  await expect(admin.locator(".account-list")).toContainText("baru@uji.local");
  await expect(admin.locator(".account-list")).toContainText("Menunggu aktivasi");
  await admin.close();

  const page = await browser.newPage();
  await asWallet(page, NEW_MANAGER);
  await page.goto("/app.html#/pengelola/masuk");
  const cf = page.locator("#claim-form");
  await cf.getByLabel("Email").fill("baru@uji.local");
  await cf.getByLabel("Password baru", { exact: true }).fill("pendek");
  await cf.getByLabel("Ulangi password baru").fill("pendek");
  await cf.getByRole("button", { name: /Tanda tangani/ }).click();
  await expect(cf.locator(".form-status")).toContainText("minimal 10 karakter");
  await cf.getByLabel("Password baru", { exact: true }).fill("password-baru-123");
  await cf.getByLabel("Ulangi password baru").fill("password-baru-123");
  await cf.getByRole("button", { name: /Tanda tangani/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Panel pengelola");
  await expect(page.getByText("belum ditunjuk sebagai pengelola kampanye mana pun")).toBeVisible();
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/#\/$/);
  await page.close();
});
