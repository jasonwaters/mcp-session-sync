import assert from "node:assert/strict";
import test from "node:test";
import {
  computeNextVersion,
  detectBump,
  parseSemver,
} from "./next-version.mjs";

test("bumps patch for fix and chore commits", () => {
  assert.equal(
    computeNextVersion({
      lastTag: "v0.3.0",
      commitMessages: ["fix(ui): dismiss warning"],
    }),
    "v0.3.1"
  );
});

test("bumps minor when a feat commit is present", () => {
  assert.equal(
    computeNextVersion({
      lastTag: "v0.3.0",
      commitMessages: ["fix(ui): typo", "feat(sync): add provider"],
    }),
    "v0.4.0"
  );
});

test("bumps major on conventional bang syntax", () => {
  assert.equal(
    computeNextVersion({
      lastTag: "v0.3.0",
      commitMessages: ["feat!: drop old format"],
    }),
    "v1.0.0"
  );
});

test("detects major bump on BREAKING CHANGE footer", () => {
  assert.equal(
    detectBump(["fix: tweak\n\nBREAKING CHANGE: new config schema"]),
    "major"
  );
});

test("honors explicit minor bump override", () => {
  assert.equal(
    computeNextVersion({
      lastTag: "v0.3.0",
      commitMessages: ["fix: minor"],
      bumpOverride: "minor",
    }),
    "v0.4.0"
  );
});

test("honors explicit patch bump override", () => {
  assert.equal(
    computeNextVersion({
      lastTag: "v0.3.0",
      commitMessages: ["feat: new"],
      bumpOverride: "patch",
    }),
    "v0.3.1"
  );
});

test("throws on invalid SemVer tag", () => {
  assert.throws(() => parseSemver("not-a-version"), /Invalid SemVer tag/);
});

test("throws on unsupported bump type", () => {
  assert.throws(
    () =>
      computeNextVersion({
        lastTag: "v0.3.0",
        commitMessages: [],
        bumpOverride: "prerelease",
      }),
    /Unsupported bump type/
  );
});
