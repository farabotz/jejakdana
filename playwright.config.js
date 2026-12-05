// Uji E2E frontend JejakDana terhadap node Hardhat lokal.
// global-setup men-deploy contract baru + seed, lalu mengembalikan config.js non-lokal setelah selesai.
const { defineConfig, devices } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "tests-e2e",
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  globalSetup: require.resolve("./tests-e2e/global-setup.js"),
  globalTeardown: require.resolve("./tests-e2e/global-teardown.js"),
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    { command: "npx hardhat node", port: 8545, reuseExistingServer: true, timeout: 120_000 },
    // Server lokal yang melayani frontend dan menjalankan API (login panel, foto) dengan data di .data-test/
    { command: "node scripts/dev-server.mjs 5173", port: 5173, reuseExistingServer: false, timeout: 60_000, env: { JD_DATA_DIR: ".data-test" } },
  ],
});
