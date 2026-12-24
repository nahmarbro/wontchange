// Starts WONTCHANGE on this computer. Run it with: node start.mjs
import { existsSync, copyFileSync } from "node:fs";
import { spawnSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

process.chdir(path.dirname(fileURLToPath(import.meta.url)));
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 12)) {
  console.log(`\nYour Node.js is too old (${process.versions.node}). Get the newest one from https://nodejs.org and try again.\n`);
  process.exit(1);
}
if (!existsSync(".env")) copyFileSync(".env.example", ".env");
process.loadEnvFile(".env");

// On Windows npm is a .cmd file, which only runs through the shell.
const options = { stdio: "inherit", shell: process.platform === "win32" };
if (!existsSync("node_modules/.wontchange-ready")) {
  console.log("\nFirst time here: getting the parts the app needs. This can take a few minutes.\n");
  const install = (...more) => spawnSync("npm", ["install", "--no-audit", "--no-fund", ...more], options).status === 0;
  if (!install() && !install("--legacy-peer-deps")) {
    console.log("\nThat didn't finish. Check your internet and try again.\n");
    process.exit(1);
  }
  const { writeFileSync } = await import("node:fs");
  writeFileSync("node_modules/.wontchange-ready", "");
}
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) console.log("\nNo secret key in .env, so the feed and some other parts won't load. READ-ME-FIRST.txt explains it.");
console.log("\nStarting WONTCHANGE. Open the link below in your browser. Close this window to stop it.\n");
spawn("npm", ["run", "dev"], options).on("exit", (code) => process.exit(code ?? 0));
