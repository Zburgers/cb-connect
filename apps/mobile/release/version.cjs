"use strict";

/**
 * Single source of truth for CB Connect mobile release versions.
 *
 *   0.1.3-alpha.1  ->  tag v0.1.3-alpha.1, Android versionName "0.1.3-alpha.1",
 *                      versionCode 10301, iOS 0.1.3 (build 10301), prerelease
 *
 * versionCode = major*1_000_000 + minor*10_000 + patch*100 + stage, where
 * stage is alpha.N -> N, beta.N -> 30+N, rc.N -> 60+N, stable -> 99 (N 1..29).
 * That keeps codes strictly increasing in semver order, so every release
 * installs over the previous one. v0.1.2-alpha.1 predates this scheme and
 * shipped versionCode 3, which is below every code the formula produces.
 */

const PATTERN = /^(0|[1-9]\d{0,3})\.(0|[1-9]\d?)\.(0|[1-9]\d?)(?:-(alpha|beta|rc)\.([1-9]\d?))?$/;
const STAGE_OFFSET = { alpha: 0, beta: 30, rc: 60 };
const STAGE_LABEL = { alpha: "Alpha", beta: "Beta", rc: "Release Candidate" };
const LEGACY_RELEASES = Object.freeze({ "0.1.2-alpha.1": 3 });
const MAX_ANDROID_VERSION_CODE = 2_100_000_000;

function parseReleaseVersion(input) {
  const version = String(input ?? "").trim().replace(/^v/, "");
  const match = PATTERN.exec(version);
  if (!match) {
    throw new Error(
      `Invalid mobile release version "${input}". Use MAJOR.MINOR.PATCH or MAJOR.MINOR.PATCH-(alpha|beta|rc).N, e.g. 0.1.3-alpha.1`,
    );
  }
  const [, majorText, minorText, patchText, stageName, stageText] = match;
  const major = Number(majorText);
  const minor = Number(minorText);
  const patch = Number(patchText);
  const stage = stageName ?? "stable";
  const stageNumber = stageText ? Number(stageText) : 0;
  if (stageName && (stageNumber < 1 || stageNumber > 29)) {
    throw new Error(`Pre-release number must be 1-29, got ${stageNumber}`);
  }
  const stageCode = stageName ? STAGE_OFFSET[stageName] + stageNumber : 99;
  const androidVersionCode = major * 1_000_000 + minor * 10_000 + patch * 100 + stageCode;
  if (androidVersionCode > MAX_ANDROID_VERSION_CODE) {
    throw new Error("Version exceeds the Android versionCode range");
  }
  const base = `${major}.${minor}.${patch}`;
  return Object.freeze({
    version,
    tag: `v${version}`,
    major,
    minor,
    patch,
    stage,
    stageNumber,
    prerelease: stage !== "stable",
    releaseName: stageName ? `CB Connect ${base} ${STAGE_LABEL[stageName]} ${stageNumber}` : `CB Connect ${base}`,
    androidVersionName: version,
    androidVersionCode,
    iosShortVersion: base,
    iosBuildNumber: String(androidVersionCode),
  });
}

/** versionCode an existing release tag shipped with, or null for foreign tags. */
function shippedVersionCode(tag) {
  const version = String(tag).replace(/^v/, "");
  if (Object.prototype.hasOwnProperty.call(LEGACY_RELEASES, version)) return LEGACY_RELEASES[version];
  try {
    return parseReleaseVersion(version).androidVersionCode;
  } catch {
    return null;
  }
}

/**
 * Throws unless `next` is new and strictly newer than every existing release
 * tag, so Android can upgrade in place and versions never go backwards.
 */
function assertNewRelease(next, existingTags) {
  const release = typeof next === "string" ? parseReleaseVersion(next) : next;
  const tags = Array.from(existingTags, String);
  if (tags.includes(release.tag)) throw new Error(`Release ${release.tag} already exists`);
  let highest = { tag: null, code: 0 };
  for (const tag of tags) {
    const code = shippedVersionCode(tag);
    if (code !== null && code > highest.code) highest = { tag, code };
  }
  if (release.androidVersionCode <= highest.code) {
    throw new Error(
      `${release.tag} (versionCode ${release.androidVersionCode}) must be newer than ${highest.tag} (versionCode ${highest.code})`,
    );
  }
  return { release, previous: highest.tag };
}

module.exports = { parseReleaseVersion, shippedVersionCode, assertNewRelease, LEGACY_RELEASES };
