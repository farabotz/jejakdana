// Akun panel khusus pengujian (data lokal .data-test, bukan akun produksi).
const { ethers } = require("ethers");

const MNEMONIC = "test test test test test test test test test test test junk";
const account = (i) => ethers.HDNodeWallet.fromPhrase(MNEMONIC, undefined, `m/44'/60'/0'/0/${i}`).address;

const ACCOUNTS = {
  admin: { email: "admin@uji.local", password: "admin-uji-12345", role: "admin", wallet: 0 },
  kalteng: { email: "kalteng@uji.local", password: "kelola-uji-12345", role: "pengelola", wallet: 2 },
};

module.exports = { ACCOUNTS, account };
