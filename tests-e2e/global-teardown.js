const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const BACKUP = path.join(os.tmpdir(), "jejakdana-e2e-config-backup.js");

module.exports = async () => {
  if (fs.existsSync(BACKUP)) {
    fs.copyFileSync(BACKUP, path.join(__dirname, "..", "frontend", "config.js"));
    fs.rmSync(BACKUP);
  }
};
