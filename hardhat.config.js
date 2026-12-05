require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config({ quiet: true });

const { SEPOLIA_RPC_URL, PRIVATE_KEY, ETHERSCAN_API_KEY, REPORT_GAS } = process.env;

// Private key hanya dibaca dari .env dan tidak pernah dicetak.
const sepoliaAccounts = PRIVATE_KEY ? [PRIVATE_KEY.startsWith("0x") ? PRIVATE_KEY : `0x${PRIVATE_KEY}`] : [];

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.28",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "cancun",
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
      // Chain lokal dimulai 14 hari lalu agar seed bisa menyebar transaksi demo ke beberapa hari
      // dan timeline terlihat realistis (seed memajukan waktu sekitar 12 hari).
      initialDate: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString(),
    },
    localhost: { url: "http://127.0.0.1:8545", chainId: 31337 },
    sepolia: {
      url: SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com",
      chainId: 11155111,
      accounts: sepoliaAccounts,
    },
  },
  etherscan: {
    // Etherscan API v2: satu API key untuk semua jaringan.
    apiKey: ETHERSCAN_API_KEY || "",
  },
  sourcify: { enabled: false },
  gasReporter: {
    enabled: REPORT_GAS === "true",
    currency: "USD",
    noColors: true,
    reportFormat: "markdown",
    outputFile: REPORT_GAS === "true" ? "docs/gas-report.raw.md" : undefined,
    excludeContracts: ["MaliciousRecipient"],
  },
  mocha: { timeout: 120000 },
};
