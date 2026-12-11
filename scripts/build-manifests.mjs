import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const root = process.cwd();
const pkg = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8")
);
const baseDist = path.join(root, "dist", "base");
const shouldZip = process.argv.includes("--zip");
const rawVersion = (process.env.EXTENSION_VERSION || pkg.version).replace(
  /^v/,
  ""
);
// WebExtension manifest versions must be dot-separated integers (strip any -prerelease suffix).
const manifestVersion = rawVersion.split("-")[0];

const ICON_SIZES = [16, 48, 128];
const BADGE_RGBA = [37, 99, 235, 255]; // Tailwind blue-600 (#2563eb)
const RING_RGBA = [255, 255, 255, 255];
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const baseManifest = {
  manifest_version: 3,
  name: "MCP Session Sync",
  version: manifestVersion,
  description:
    "Sync signed-in retail browser sessions to your self-hosted MCP servers.",
  action: {
    default_popup: "index.html",
    default_title: "MCP Session Sync",
    default_icon: {
      16: "icons/icon-16.png",
      48: "icons/icon-48.png",
      128: "icons/icon-128.png",
    },
  },
  icons: {
    16: "icons/icon-16.png",
    48: "icons/icon-48.png",
    128: "icons/icon-128.png",
  },
  options_ui: {
    page: "index.html?view=settings",
    open_in_tab: true,
  },
  permissions: ["cookies", "storage", "activeTab", "scripting"],
  // Covers retail cookie domains plus user-configured self-hosted HTTPS MCP endpoints.
  host_permissions: ["https://*/*"],
};

function writeSimpleIcons(targetDir) {
  const iconDir = path.join(targetDir, "icons");
  fs.mkdirSync(iconDir, { recursive: true });
  for (const size of ICON_SIZES) {
    fs.writeFileSync(
      path.join(iconDir, `icon-${size}.png`),
      createSolidIconPNG(size)
    );
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createSolidIconPNG(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const center = (size - 1) / 2;
  const rOuter = size * 0.46;
  const rRingOut = size * 0.28;
  const rRingIn = size * 0.17;

  for (let y = 0; y < size; y++) {
    const rowOffset = y * (size * 4 + 1);
    raw[rowOffset] = 0;
    for (let x = 0; x < size; x++) {
      const dx = x - center;
      const dy = y - center;
      const dist = Math.hypot(dx, dy);
      if (dist > rOuter) {
        continue;
      }
      const isRing =
        dist >= rRingIn &&
        dist <= rRingOut &&
        !(dx > 0 && Math.abs(dy) < size * 0.06);
      const rgba = isRing ? RING_RGBA : BADGE_RGBA;
      const px = rowOffset + 1 + x * 4;
      raw[px] = rgba[0];
      raw[px + 1] = rgba[1];
      raw[px + 2] = rgba[2];
      raw[px + 3] = rgba[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA

  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function buildTarget(target, manifestOverrides) {
  const outDir = path.join(root, "dist", target);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.cpSync(baseDist, outDir, { recursive: true });
  writeSimpleIcons(outDir);

  const manifest = { ...baseManifest, ...manifestOverrides };
  fs.writeFileSync(
    path.join(outDir, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n"
  );

  if (shouldZip) {
    const zipPath = path.join(
      root,
      "dist",
      `mcp-session-sync-${target}-v${rawVersion}.zip`
    );
    fs.rmSync(zipPath, { force: true });
    execFileSync("zip", ["-rq", zipPath, "."], { cwd: outDir });
    console.log(`Packaged ${path.relative(root, zipPath)}`);
  }
}

buildTarget("chrome", {});
buildTarget("firefox", {
  browser_specific_settings: {
    gecko: {
      id: "mcp-session-sync@jasonwaters.dev",
      strict_min_version: "142.0",
      update_url:
        "https://raw.githubusercontent.com/jasonwaters/mcp-session-sync/main/updates.json",
      data_collection_permissions: {
        required: ["none"],
      },
    },
  },
});

console.log("Built dist/chrome and dist/firefox");
