import type { ExpoConfig } from "expo/config";
import targets from "./src/auth/targets.json";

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
const googleServicesFile = process.env.CB_ANDROID_GOOGLE_SERVICES_JSON?.trim() || undefined;

const config: ExpoConfig = {
  name: production ? "CB Connect" : "CB Connect (Internal)",
  slug: "cb-connect",
  scheme: production ? "cbconnect" : "cbconnectbeta",
  version: production ? "0.1.0" : "0.0.1",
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
    "./plugins/withOwnerAndroidSigning.cjs",
  ],
  ios: { bundleIdentifier: identifier },
  android: {
    package: identifier,
    // FCM client config; supplied at build time from the owner's host, never committed.
    ...(googleServicesFile ? { googleServicesFile } : {}),
    versionCode: 1,
    allowBackup: false,
    blockedPermissions: [
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
    ],
  },
  extra: { mobileEnvironment: environment },
};
export default config;
