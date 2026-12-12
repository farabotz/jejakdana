// Halaman awal (landing): angka dibaca dari contract, tautan ke aplikasi berfungsi, dan tampil rapi di HP.
const { test, expect, eth, expected } = require("./helpers");

test.describe("halaman awal", () => {
  test("angka ringkasan dan daftar kampanye sesuai data di contract", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("jejak yang bisa Anda periksa sendiri");
    await expect(page.locator('[data-live="donated"]')).toHaveText(eth(expected.totalDonated));
    await expect(page.locator('[data-live="disbursed"]')).toHaveText(eth(expected.totalDisbursed));
    await expect(page.locator('[data-live="campaigns"]')).toHaveText(String(expected.campaignCount));
    await expect(page.locator('[data-live="recipients"]')).toHaveText(String(expected.recipientCount));
    await expect(page.locator("#campaign-list .lp-campaign")).toHaveCount(expected.campaignCount);
    await expect(page.locator("#footer-contract")).toContainText(/0x[0-9a-fA-F]{40}/);
  });

  test("tautan membuka aplikasi di kampanye yang tepat", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#campaign-list .lp-campaign")).toHaveCount(expected.campaignCount);
    await page.locator("#campaign-list .lp-campaign").first().getByRole("link").click();
    await expect(page).toHaveURL(/app\.html#\/kampanye\/0$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.goto("/");
    await page.getByRole("link", { name: "Lacak donasi saya" }).click();
    await expect(page).toHaveURL(/app\.html#\/lacak$/);
  });

  test("HP 375px: tidak ada overflow dan navigasi tetap bisa dipakai", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await expect(page.locator("#campaign-list .lp-campaign")).toHaveCount(expected.campaignCount);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByRole("link", { name: "Cari kampanye" }).click();
    await expect(page.locator("#kampanye-judul")).toBeInViewport();
  });

  test("keyboard: skip link melompat ke konten", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Lewati ke konten" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#isi")).toBeFocused();
  });
});
