import { execFileSync } from "node:child_process";
import path from "node:path";

const targetDir = path.join(process.cwd(), "dist", "firefox");

let rawOutput = "";
try {
  rawOutput = execFileSync(
    "npx",
    ["addons-linter", "--self-hosted", "--output=json", targetDir],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
} catch (err) {
  // addons-linter exits non-zero when errors are found, still printing JSON to stdout.
  rawOutput = err.stdout?.toString() ?? "";
  if (!rawOutput) {
    console.error(err.stderr?.toString() || err.message);
    process.exit(1);
  }
}

const report = JSON.parse(rawOutput);
const errors = report.errors ?? [];
const warnings = report.warnings ?? [];
const manifestWarnings = warnings.filter((m) => m.file === "manifest.json");
const otherWarnings = warnings.filter((m) => m.file !== "manifest.json");

for (const msg of [...errors, ...manifestWarnings]) {
  const level = (msg._type ?? "error").toUpperCase();
  console.error(
    `[${level}] ${msg.file ?? "addon"}: ${msg.message} — ${msg.description}`
  );
}
for (const msg of otherWarnings) {
  console.warn(`[WARN] ${msg.file ?? "addon"}: ${msg.message}`);
}

if (errors.length > 0 || manifestWarnings.length > 0) {
  console.error(
    `Firefox AMO lint failed: ${errors.length} error(s), ${manifestWarnings.length} manifest warning(s).`
  );
  process.exit(1);
}

console.log(
  `Firefox AMO lint passed: 0 errors, 0 manifest warnings (${otherWarnings.length} bundled-JS warning(s)).`
);
