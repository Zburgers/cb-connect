import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);

describe("G6 free Apple Personal Team entitlements", () => {
  it("removes APNs and Sign in with Apple and keeps everything else", async () => {
    const plugin = require("./withFreeAppleTeamEntitlements.cjs") as (config: object) => {
      mods: { ios: { entitlements: (config: object) => Promise<{ modResults: Record<string, unknown> }> } };
    };
    const config = plugin({ name: "x", slug: "x" });
    const result = await config.mods.ios.entitlements({
      modResults: {
        "aps-environment": "development",
        "com.apple.developer.applesignin": ["Default"],
        "keychain-access-groups": ["x"],
      },
      modRequest: { nextMod: async (value: object) => value, platform: "ios", modName: "entitlements" },
    });
    expect(result.modResults).toEqual({ "keychain-access-groups": ["x"] });
  });

  it("is registered before the plugins that add those entitlements", () => {
    const source = readFileSync(new URL("../app.config.ts", import.meta.url), "utf8");
    const order = (name: string) => source.indexOf(name);
    expect(order("./plugins/withFreeAppleTeamEntitlements.cjs")).toBeGreaterThan(-1);
    expect(order("./plugins/withFreeAppleTeamEntitlements.cjs")).toBeLessThan(order('"@clerk/expo"'));
    expect(order("./plugins/withFreeAppleTeamEntitlements.cjs")).toBeLessThan(order('"expo-notifications"'));
  });
});
