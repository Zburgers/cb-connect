#!/usr/bin/env node
// Validates a requested mobile release version against existing tags and
// emits every derived identity. Usage: node scripts/mobile/release-plan.mjs 0.1.3-alpha.1
import { appendFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { assertNewRelease } = require("../../apps/mobile/release/version.cjs");

const requested = process.argv[2];
if (!requested) throw new Error("Usage: release-plan.mjs <version>");
const tags = execFileSync("git", ["tag", "--list", "v*"], { encoding: "utf8" })
  .split("\n")
  .map((t) => t.trim())
  .filter(Boolean);
const { release, previous } = assertNewRelease(requested, tags);

const outputs = {
  version: release.version,
  tag: release.tag,
  release_name: release.releaseName,
  prerelease: String(release.prerelease),
  android_version_code: String(release.androidVersionCode),
  android_version_name: release.androidVersionName,
  ios_short_version: release.iosShortVersion,
  ios_build_number: release.iosBuildNumber,
  previous_tag: previous ?? "",
};
for (const [key, value] of Object.entries(outputs)) console.log(`${key}=${value}`);
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(outputs).map(([k, v]) => `${k}=${v}\n`).join(""));
}
