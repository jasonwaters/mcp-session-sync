import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Keep in sync with .github/workflows/release.yml on.push.paths (GitHub Actions requires static YAML).
const EXTENSION_PATHS = [
  "src",
  "scripts",
  "index.html",
  "package.json",
  "package-lock.json",
  "vite.config.ts",
  "tsconfig.json",
];

const INITIAL_TAG = "v0.0.0";
const COMMIT_SEPARATOR = "\x1e";
const BREAKING_PATTERN =
  /(^|\n)(BREAKING CHANGE:|BREAKING-CHANGE:)|^[a-z]+(\([^)]+\))?!:/m;
const FEAT_PATTERN = /^feat(\([^)]+\))?:/m;

const BUMP_TRANSFORMS = {
  major: ([major]) => `v${major + 1}.0.0`,
  minor: ([major, minor]) => `v${major}.${minor + 1}.0`,
  patch: ([major, minor, patch]) => `v${major}.${minor}.${patch + 1}`,
};

export function parseSemver(tag) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(tag.trim());
  if (!match) {
    throw new Error(`Invalid SemVer tag: "${tag}"`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function detectBump(commitMessages) {
  let bump = "patch";
  for (const message of commitMessages) {
    if (BREAKING_PATTERN.test(message)) {
      return "major";
    }
    if (FEAT_PATTERN.test(message)) {
      bump = "minor";
    }
  }
  return bump;
}

export function computeNextVersion({
  lastTag,
  commitMessages,
  bumpOverride = "auto",
}) {
  const version = parseSemver(lastTag);
  const bump =
    bumpOverride === "auto" ? detectBump(commitMessages) : bumpOverride;
  const transform = BUMP_TRANSFORMS[bump];
  if (!transform) {
    throw new Error(`Unsupported bump type: "${bump}"`);
  }
  return transform(version);
}

function getLatestTag() {
  const raw = execFileSync(
    "git",
    ["tag", "-l", "v[0-9]*.[0-9]*.[0-9]*", "--sort=-v:refname"],
    { encoding: "utf8" }
  );
  const tags = raw
    .split("\n")
    .map((line) => line.trim())
    .filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag));
  return tags[0] ?? INITIAL_TAG;
}

function getCommitMessagesSince(lastTag) {
  const range = lastTag === INITIAL_TAG ? "HEAD" : `${lastTag}..HEAD`;
  const raw = execFileSync(
    "git",
    ["log", "--format=%B%x1e", range, "--", ...EXTENSION_PATHS],
    { encoding: "utf8" }
  );
  return raw
    .split(COMMIT_SEPARATOR)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const bumpOverride = process.argv[2] || "auto";
  const lastTag = getLatestTag();
  const commitMessages = getCommitMessagesSince(lastTag);
  process.stdout.write(
    `${computeNextVersion({ lastTag, commitMessages, bumpOverride })}\n`
  );
}
