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
    { command: "npx http-server frontend -p 5173 -c-1 --silent", port: 5173, reuseExistingServer: true, timeout: 60_000 },
  ],
});
