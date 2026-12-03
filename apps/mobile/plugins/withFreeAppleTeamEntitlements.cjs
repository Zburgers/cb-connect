const { withEntitlementsPlist } = require("expo/config-plugins");

// The iPhone build is signed locally with a free Apple Account (Personal
// Team), which cannot provision Push Notifications or Sign in with Apple.
// expo-notifications and @clerk/expo add those entitlements unconditionally,
// so remove them. Push on iPhone uses the Home Screen web app instead, and
// sign-in uses Clerk's hosted browser flow. Config-plugin mods run in reverse
// registration order: keep this plugin listed BEFORE both of them.
const UNSUPPORTED_ON_FREE_TEAM = ["aps-environment", "com.apple.developer.applesignin"];

module.exports = function withFreeAppleTeamEntitlements(config) {
  return withEntitlementsPlist(config, (mod) => {
    for (const key of UNSUPPORTED_ON_FREE_TEAM) delete mod.modResults[key];
    return mod;
  });
};
