#!/usr/bin/env node

const { spawn } = require("node:child_process");
const path = require("node:path");
const electronPath = require("electron");

const appRoot = path.resolve(__dirname, "..");
const args = process.argv.slice(2);

// Wayland does not let normal clients position or pin their windows. Running
// through XWayland gives the overlay the screen placement and stacking it needs.
if (process.platform === "linux") {
  if (!args.some((arg) => arg.startsWith("--ozone-platform"))) {
    args.unshift("--ozone-platform=x11");
  }
  if (!args.includes("--enable-transparent-visuals")) {
    args.unshift("--enable-transparent-visuals");
  }
}

args.push(appRoot);

const child = spawn(electronPath, args, { stdio: "inherit" });

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (!child.killed) child.kill(signal);
  });
}

child.on("error", (error) => {
  console.error("[break-overlay] could not start Electron:", error.message);
  process.exit(1);
});

child.on("close", (code, signal) => {
  if (signal) {
    process.exit(0);
  }
  process.exit(code ?? 0);
});
