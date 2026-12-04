export type ReleaseVersion = Readonly<{
  version: string;
  tag: string;
  major: number;
  minor: number;
  patch: number;
  stage: "alpha" | "beta" | "rc" | "stable";
  stageNumber: number;
  prerelease: boolean;
  releaseName: string;
  androidVersionName: string;
  androidVersionCode: number;
  iosShortVersion: string;
  iosBuildNumber: string;
}>;

export declare function parseReleaseVersion(input: string): ReleaseVersion;
export declare function shippedVersionCode(tag: string): number | null;
export declare function assertNewRelease(
  next: string | ReleaseVersion,
  existingTags: Iterable<string>,
): { release: ReleaseVersion; previous: string | null };
export declare const LEGACY_RELEASES: Readonly<Record<string, number>>;
