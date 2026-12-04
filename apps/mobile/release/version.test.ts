import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import type * as VersionModule from "./version.cjs";

const { assertNewRelease, parseReleaseVersion, shippedVersionCode } = createRequire(import.meta.url)(
  "./version.cjs",
) as typeof VersionModule;

describe("mobile release versions", () => {
  it("maps an alpha to every platform identity", () => {
    expect(parseReleaseVersion("0.1.3-alpha.1")).toMatchObject({
      tag: "v0.1.3-alpha.1",
      prerelease: true,
      releaseName: "CB Connect 0.1.3 Alpha 1",
      androidVersionName: "0.1.3-alpha.1",
      androidVersionCode: 10301,
      iosShortVersion: "0.1.3",
      iosBuildNumber: "10301",
    });
    expect(parseReleaseVersion("v1.0.0")).toMatchObject({ prerelease: false, androidVersionCode: 1000099, releaseName: "CB Connect 1.0.0" });
  });

  it("orders versionCodes exactly like semver, including pre-release stages", () => {
    const ordered = [
      "0.1.2-alpha.2",
      "0.1.2-alpha.29",
      "0.1.2-beta.1",
      "0.1.2-rc.1",
      "0.1.2-rc.29",
      "0.1.2",
      "0.1.3-alpha.1",
      "0.2.0-alpha.1",
      "0.99.99",
      "1.0.0-alpha.1",
      "1.0.0",
    ].map((v) => parseReleaseVersion(v).androidVersionCode);
    expect([...ordered].sort((a, b) => a - b)).toEqual(ordered);
    expect(new Set(ordered).size).toBe(ordered.length);
  });

  it.each(["", "0.1", "0.1.3-alpha", "0.1.3-alpha.0", "0.1.3-alpha.30", "0.1.3-dev.1", "01.1.3", "0.100.0", "0.1.3+build", " 0.1.3-ALPHA.1"])(
    "rejects %j",
    (bad) => {
      expect(() => parseReleaseVersion(bad)).toThrow();
    },
  );

  it("refuses duplicates and anything not newer than the latest release", () => {
    const tags = ["v0.1.1", "v0.1.2-alpha.1", "not-a-release"];
    expect(shippedVersionCode("v0.1.2-alpha.1")).toBe(3);
    expect(assertNewRelease("0.1.2-alpha.2", tags)).toMatchObject({ previous: "v0.1.1" });
    expect(() => assertNewRelease("0.1.2-alpha.1", tags)).toThrow(/already exists/);
    expect(() => assertNewRelease("0.1.0", tags)).toThrow(/must be newer than v0.1.1/);
    expect(() => assertNewRelease("0.1.3-alpha.1", ["v0.1.3"])).toThrow(/must be newer/);
  });
});
