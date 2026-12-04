import type { ExpoConfig } from "expo/config";
import targets from "./src/auth/targets.json";
import { parseReleaseVersion } from "./release/version.cjs";

const environment = process.env.EXPO_PUBLIC_MOBILE_ENVIRONMENT ?? "synthetic";
if (environment !== "synthetic" && environment !== "production") {
  throw new Error("Unknown mobile build profile");
}
const production = environment === "production";
// Validate production builds at configuration time as well as at runtime.
if (production) {
  const key = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
  const encoded = key.slice("pk_live_".length);
  if (
    !key.startsWith("pk_live_") ||
    !/^[A-Za-z0-9_-]+$/.test(encoded) ||
    encoded.length % 4 === 1 ||
    Buffer.from(encoded, "base64url").toString("utf8") !== `${targets.production.issuer}$` ||
    process.env.EXPO_PUBLIC_CONVEX_URL !== targets.production.convexUrl
  ) {
    throw new Error("Invalid production mobile build identity");
  }
}
const identifier = production ? "tech.builtbynaki.cbconnect" : "tech.builtbynaki.cbconnect.beta";
// Release builds take every version identity from one input (see release/version.cjs).
// Production builds must be released builds; local synthetic builds use a dev identity.
const releaseVersionInput = process.env.CB_MOBILE_RELEASE_VERSION?.trim();
if (production && !releaseVersionInput) {
  throw new Error("Production mobile builds require CB_MOBILE_RELEASE_VERSION (e.g. 0.1.3-alpha.1)");
}
const release = releaseVersionInput ? parseReleaseVersion(releaseVersionInput) : null;
const googleServicesFile = process.env.CB_ANDROID_GOOGLE_SERVICES_JSON?.trim() || undefined;

const config: ExpoConfig = {
  name: production ? "CB Connect" : "CB Connect (Internal)",
  slug: "cb-connect",
  scheme: production ? "cbconnect" : "cbconnectbeta",
  version: release?.iosShortVersion ?? "0.0.0",
  icon: "./assets/app-icon.png",
  orientation: "portrait",
  plugins: [
    // G6: strips APNs and Sign in with Apple so a free Apple Personal Team can
    // sign the IPA. Mods run in reverse order, so this must precede both adders.
    "./plugins/withFreeAppleTeamEntitlements.cjs",
    "expo-router",
    "expo-secure-store",
    "@clerk/expo",
    "expo-font",
    "@react-native-community/datetimepicker",
    "expo-sharing",
    ["expo-notifications", { color: "#7C9A7E" }],
    // Required for the app to launch on iOS 27 (UIScene lifecycle).
    ["expo-build-properties", { ios: { enableSceneSupport: true } }],
    "./plugins/withOwnerAndroidSigning.cjs",
    // Android liquid glass (Compose). Pins Kotlin compose plugin 2.1.20, matching React Native 0.86.
    "expo-liquid-glass-native",
  ],
  ios: { bundleIdentifier: identifier, buildNumber: release?.iosBuildNumber ?? "1" },
  android: {
    package: identifier,
    // FCM client config; supplied at build time from the owner's host, never committed.
    ...(googleServicesFile ? { googleServicesFile } : {}),
    version: release?.androidVersionName ?? "0.0.0-dev",
    versionCode: release?.androidVersionCode ?? 1,
    allowBackup: false,
    blockedPermissions: [
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
    ],
  },
  extra: { mobileEnvironment: environment, releaseVersion: release?.version ?? "dev" },
};
export default config;
