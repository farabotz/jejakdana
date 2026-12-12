// Mode publik (tanpa wallet): angka harus sama dengan data seed.
const { test, expect, account, eth, expected, BUKTI } = require("./helpers");

test.describe("mode publik tanpa MetaMask", () => {
  test("beranda menampilkan total sesuai seed", async ({ page }) => {
    await page.goto("/app.html#/");
    await expect(page.getByTestId("total-donated")).toHaveText(eth(expected.totalDonated));
    await expect(page.getByTestId("total-disbursed")).toHaveText(eth(expected.totalDisbursed));
    await expect(page.getByTestId("verified-count")).toHaveText(String(expected.recipientCount));
    await expect(page.getByTestId("confirmed-count")).toContainText(`${expected.confirmedCount} dari ${expected.disbursementCount}`);
    await expect(page.getByTestId("campaign-row")).toHaveCount(expected.campaignCount);
    await expect(page.getByRole("button", { name: "Hubungkan MetaMask" })).toBeVisible();
  });

  test("detail kampanye: statistik, diagram, timeline, donasi, dan hash tx", async ({ page }) => {
    const c = expected.perCampaign[0];
    await page.goto("/app.html#/");
    await page.getByRole("link", { name: c.title }).first().click();
    await expect(page).toHaveURL(/#\/kampanye\/0$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.title);
    await page.getByRole("button", { name: "Donasi ke kampanye ini" }).click();
    await expect(page.locator("#donate-amount")).toBeFocused();
    await expect(page.locator("#donate-amount")).toBeInViewport();
    await expect(page.getByTestId("stat-donated")).toHaveText(eth(c.donated));
    await expect(page.getByTestId("stat-disbursed")).toHaveText(eth(c.disbursed));
    await expect(page.getByTestId("stat-available")).toHaveText(eth(c.available));
    await expect(page.getByTestId("stat-donors")).toHaveText(String(c.donorCount));
    await expect(page.locator(".flow-svg")).toBeVisible();
    await expect(page.getByText("Deskripsi cocok dengan hash on-chain")).toBeVisible();
    await expect(page.getByTestId("disbursement")).toHaveCount(2);
    await expect(page.getByTestId("disbursement").getByText("Dikonfirmasi penerima")).toHaveCount(2);
    await expect(page.getByTestId("donations-table").locator("tbody tr")).toHaveCount(4);
    // Hash tx dicari lewat event per blok: semua harus terisi.
    await expect(page.locator("[data-tx]").filter({ hasText: /^tx 0x/ })).toHaveCount(4 + 2 + 2);
  });

  test("verifikasi bukti: file asli cocok, file lain tidak cocok, link cocok", async ({ page }) => {
    await page.goto("/app.html#/kampanye/0");
    const item = page.locator('[data-testid=disbursement][data-id="0"]');
    await item.getByText("Verifikasi bukti").click();
    await item.locator("input[type=file]").setInputFiles(BUKTI("nota-masker-obat-riau.txt"));
    await expect(item.locator(".verify-result")).toContainText("Cocok ✓");
    await item.locator("input[type=file]").setInputFiles(BUKTI("layanan-ispa-oki.txt"));
    await expect(item.locator(".verify-result")).toContainText("Tidak cocok ✗");
    await item.getByRole("button", { name: "Hitung langsung dari link bukti" }).click();
    await expect(item.locator(".verify-result")).toContainText("Cocok ✓");
  });

  test("kampanye yang ditutup tidak menampilkan form donasi", async ({ page }) => {
    await page.goto("/app.html#/kampanye/2");
    await expect(page.getByText("Donasi ditutup")).toBeVisible();
    await expect(page.locator("#donate-form")).toHaveCount(0);
    await expect(page.locator("[data-jump-donate]")).toHaveCount(0);
    await expect(page.getByText("tetap disalurkan ke penerima terverifikasi")).toBeVisible();
  });

  test("kampanye yang tidak ada menampilkan pesan jelas", async ({ page }) => {
    await page.goto("/app.html#/kampanye/99");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kampanye #99 tidak ditemukan");
  });

  test("halaman penerima menampilkan 5 penerima dan konfirmasinya", async ({ page }) => {
    await page.goto("/app.html#/penerima");
    const rows = page.getByTestId("recipients-table").locator("tbody tr");
    await expect(rows).toHaveCount(5);
    await expect(rows.filter({ hasText: "CV Napas Sehat Logistik" })).toContainText("1 dari 1 penyaluran");
    await expect(rows.filter({ hasText: "Klinik Pratama Desa Pedamaran" })).toContainText("0 dari 1 penyaluran");
  });

  test("lacak donasi: alamat valid menampilkan estimasi, alamat salah ditolak", async ({ page }) => {
    await page.goto("/app.html#/lacak");
    await page.getByLabel("Alamat wallet donatur").fill("bukan-alamat");
    await page.getByRole("button", { name: "Tampilkan donasi" }).click();
    await expect(page.getByText("Alamat tidak valid")).toBeVisible();

    const donor = account(8); // donatur #0 di seed: 1,5 ETH Riau + 0,6 ETH Sumsel
    await page.getByLabel("Alamat wallet donatur").fill(donor);
    await page.getByRole("button", { name: "Tampilkan donasi" }).click();
    await expect(page).toHaveURL(new RegExp(`#/lacak/${donor}$`));
    await expect(page.getByTestId("track-total")).toHaveText("2,1 ETH");
    await expect(page.getByTestId("track-block")).toHaveCount(2);
    await expect(page.getByText("Ini estimasi, bukan jejak koin per koin.")).toBeVisible();

    await page.getByLabel("Alamat wallet donatur").fill(account(19));
    await page.getByRole("button", { name: "Tampilkan donasi" }).click();
    await expect(page.getByText("Belum ada donasi dari alamat ini")).toBeVisible();
  });

  test("tentang menampilkan alamat contract dan batasan", async ({ page }) => {
    await page.goto("/app.html#/tentang");
    await expect(page.getByTestId("contract-address")).toHaveText(/^0x[0-9a-fA-F]{40}$/);
    await expect(page.getByText("Mil terakhir terjadi di luar blockchain.")).toBeVisible();
  });

  test("panel admin tanpa login diarahkan ke halaman masuk admin", async ({ page }) => {
    await page.goto("/app.html#/admin");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Masuk panel admin");
    await expect(page).toHaveURL(/#\/admin\/masuk$/);
    await page.goto("/app.html#/pengelola");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Masuk panel pengelola");
  });

  test("HP 375px: tidak ada overflow horizontal dan menu bisa dibuka/ditutup", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const hash of ["#/", "#/kampanye/0", "#/kampanye/1", "#/penerima", `#/lacak/${account(8)}`, "#/tentang", "#/admin"]) {
      await page.goto(`/app.html${hash}`);
      await expect(page.locator(".state-loading")).toHaveCount(0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `overflow di ${hash}`).toBeLessThanOrEqual(0);
    }
    const toggle = page.getByRole("button", { name: "Menu" });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("link", { name: "Penerima", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  test("keyboard: skip link, navigasi Tab/Enter, dan buka verifikasi bukti", async ({ page }) => {
    await page.goto("/app.html#/");
    await expect(page.getByTestId("campaign-row")).toHaveCount(expected.campaignCount);
    await page.keyboard.press("Tab");
    await expect(page.locator(".skip-link")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();
    await expect(page).toHaveURL(/#\/$/);

    await page.getByRole("link", { name: "Penerima", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#\/penerima$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();

    await page.goto("/app.html#/kampanye/0");
    const summary = page.locator('[data-testid=disbursement][data-id="0"] summary');
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator('[data-testid=disbursement][data-id="0"] details')).toHaveAttribute("open", "");
  });
});
