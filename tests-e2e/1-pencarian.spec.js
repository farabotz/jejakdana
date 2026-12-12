const { test, expect, expected } = require("./helpers");

test("pencarian, status, dan pintasan donasi di HP", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/app.html#/");
  const search = page.getByRole("searchbox");
  const rows = page.locator(".campaign-row:visible");
  await search.fill("  RIau  pelalawan ");
  await expect(rows).toHaveCount(1);
  await search.fill("Sumatera Selatan");
  await expect(rows).toHaveCount(1);
  await expect(rows.getByText("Donasi ditutup")).toBeVisible();
  await page.getByRole("checkbox").check();
  await expect(rows).toHaveCount(0);
  await expect(page.locator("#result-count")).toContainText("Tidak ada");
  await page.getByRole("button", { name: "Hapus filter" }).click();
  await expect(rows).toHaveCount(expected.campaignCount);
  await search.fill("Riau");
  await rows.getByRole("link", { name: /^Donasi ke/ }).click();
  await expect(page.locator("#donate-amount")).toBeFocused();
  const quick = page.getByRole("button", { name: "0,0005", exact: true });
  await quick.click();
  await expect(page.locator("#donate-amount")).toHaveValue("0,0005");
  await expect(quick).toHaveAttribute("aria-pressed", "true");
  await page.locator("#donate-amount").fill("0,002");
  await expect(quick).toHaveAttribute("aria-pressed", "false");
  await page.goBack();
  await expect(search).toHaveValue("Riau");
  await expect(rows).toHaveCount(1);
});

test("RPC sibuk dan jaringan salah disisihkan, lalu pembaca yang berhasil dipakai kembali", async ({ page }) => {
  await page.goto("/app.html#/tentang");
  await expect(page.getByTestId("contract-address")).toBeVisible();
  const result = await page.evaluate(async () => {
    const { initChain, provider, getConfig } = await import("/chain.js");
    const calls = [];
    const original = window.fetch;
    const config = getConfig();
    try {
      initChain({ ...config, chainId: 11155111, rpcUrl: "https://example.org/reader" });
      window.fetch = async (url, options) => {
        calls.push(url);
        if (calls.length === 1) return new Response("", { status: 429 });
        return Response.json(JSON.parse(options.body).reverse().map(({ id, method }) => ({
          jsonrpc: "2.0", id,
          result: method === "eth_chainId" ? (calls.length === 2 ? "0x1" : "0xaa36a7") : "0x2a",
        })));
      };
      const first = await provider().send("eth_blockNumber", []);
      const next = await provider().send("eth_blockNumber", []);
      return { calls, first, next };
    } finally {
      window.fetch = original;
    }
  });
  expect(result.calls).toHaveLength(4);
  expect(result.calls[2]).toBe(result.calls[3]);
  expect(result.first).toBe("0x2a");
  expect(result.next).toBe("0x2a");
});

test("daftar tetap terbaca saat data tambahan gagal, lalu pulih tanpa kehilangan filter", async ({ page }) => {
  await page.goto("/app.html#/tentang");
  await expect(page.getByTestId("contract-address")).toBeVisible();
  await page.evaluate(async () => {
    const { provider, contractInterface } = await import("/chain.js");
    const rpc = provider();
    const send = rpc._send.bind(rpc);
    const selector = contractInterface().getFunction("getRecipientList").selector;
    rpc._send = async (payload) => {
      if ([payload].flat().some((p) => p.params[0]?.data === selector)) {
        rpc._send = send;
        throw new Error("Simulasi gangguan pembaca");
      }
      return send(payload);
    };
  });
  await page.getByRole("link", { name: "Kampanye", exact: true }).click();
  await page.getByRole("searchbox").fill("Riau");
  await page.locator("#latest-data button").click();
  await expect(page.locator(".latest-list")).toBeVisible();
  await expect(page.getByRole("searchbox")).toHaveValue("Riau");
  await expect(page.locator(".campaign-row:visible")).toHaveCount(1);
});
