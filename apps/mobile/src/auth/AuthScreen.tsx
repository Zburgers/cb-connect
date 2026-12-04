import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Link } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useHostedAuth } from "@clerk/expo/hosted-auth";
import { mobileColors } from "../theme/tokens";
import { bloomFonts } from "../theme/typography";
import { BrandMark } from "../components/BrandMark";
import { MoodBackground } from "../components/MoodBackground";
import Ionicons from "@expo/vector-icons/Ionicons";
import { GlassPanel } from "../ui/bloom";

export function AuthScreen({ mode }: { mode: "sign-in" | "sign-up" }): React.JSX.Element {
  const { isLoaded, isSignedIn, signOut } = useAuth();
  const { startHostedAuth } = useHostedAuth();
  const dark = useColorScheme() === "dark";
  const palette = dark ? mobileColors.dark : mobileColors.light;
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSignIn = mode === "sign-in";
  const action = isSignIn ? "sign-in" : "sign-up";
  const primaryLabel = isSignedIn
    ? isSignIn ? "Switch Account" : "Create New Account"
    : isSignIn ? "Sign In" : "Sign Up";

  if (!isLoaded) {
    return (
      <View
        style={[styles.container, { backgroundColor: palette.background, justifyContent: "center", alignItems: "center" }]}
        accessibilityRole="progressbar"
        accessibilityLabel={`Loading ${action}`}
      >
        <ActivityIndicator size="large" />
      </View>
    );
  }

  const handleAuth = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      if (isSignedIn) await signOut();
      const { createdSessionId } = await startHostedAuth({
        mode: isSignIn ? "sign-in" : "sign-up",
      });
      if (!createdSessionId) {
        setError(`Unable to complete ${action}. Please try again.`);
      }
    } catch {
      setError(`Unable to complete ${action}. Please try again.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      await signOut();
    } catch {
      setError("Unable to sign out. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <MoodBackground phase={null} together dark={dark} background={palette.background} />
      <View style={styles.markArea}>
        <BrandMark colors={[palette.phase.menstruation, palette.phase.luteal]} rim={dark ? "rgba(244,236,230,0.55)" : "rgba(27,28,46,0.35)"} />
      </View>
      <View style={styles.bottom}>
        <Text accessibilityRole="header" style={[styles.title, { color: palette.foreground }]}>
          {isSignIn ? "Two people,\none " : "Start your\nshared "}<Text style={{ fontFamily: bloomFonts.displayItalic, fontSize: 44, lineHeight: 48 }}>rhythm.</Text>
        </Text>
        <Text style={[styles.subtitle, { color: palette.muted }]}>
          {isSignIn ? "Track privately. Share only what helps." : "Create your CB Connect account. Nothing is shared until you choose."}
        </Text>

        {error ? (
          <Text accessibilityRole="alert" style={[styles.error, { backgroundColor: palette.highlight, color: palette.accentInk }]}>
            {error}
          </Text>
        ) : null}

        {isSignedIn ? (
          <View style={styles.notice}>
            <Text style={[styles.secondaryText, { color: palette.foreground }]}>You are currently signed in.</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sign out of current account"
              style={[styles.button, styles.secondaryButton, { borderColor: palette.border }]}
              disabled={isSubmitting}
              onPress={handleSignOut}
            >
              <Text style={[styles.buttonText, { color: palette.foreground }]}>Sign out</Text>
            </Pressable>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isSignIn ? "Sign in with Clerk" : "Create account with Clerk"}
          style={({ pressed }) => [styles.glassWrap, { shadowColor: palette.accent, transform: [{ scale: pressed ? 0.98 : 1 }] }, isSubmitting && styles.disabled]}
          disabled={isSubmitting}
          onPress={handleAuth}
        >
          <GlassPanel dark={dark} palette={palette} radius={27} interactive style={styles.glassButton}>
            <LinearGradient pointerEvents="none" colors={dark ? ["rgba(241,159,145,0.18)", "rgba(241,159,145,0.04)"] : ["rgba(255,214,190,0.55)", "rgba(255,240,230,0.15)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 27 }]} />
            {isSubmitting ? (
              <ActivityIndicator color={palette.foreground} size="small" />
            ) : (
              <Text style={[styles.buttonText, { color: palette.foreground }]}>
                {primaryLabel}
              </Text>
            )}
          </GlassPanel>
        </Pressable>

        <Link href={isSignIn ? "/(auth)/sign-up" : "/(auth)/sign-in"} asChild>
          <Pressable accessibilityRole="link" style={StyleSheet.flatten([styles.button, styles.secondaryButton, { borderColor: palette.outline }])}>
            <Text style={[styles.buttonText, { color: palette.foreground }]}>{isSignIn ? "Create an account" : "I already have an account"}</Text>
          </Pressable>
        </Link>
        <View style={styles.fineRow}><Ionicons name="lock-closed-outline" size={13} color={palette.faint} /><Text style={[styles.fine, { color: palette.faint }]}>Private by default</Text></View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "flex-end", padding: 24, paddingBottom: 40 },
  markArea: { position: "absolute", top: "18%", left: 0, right: 0, alignItems: "center" },
  bottom: { width: "100%", maxWidth: 440, alignSelf: "center", gap: 10 },
  title: { fontFamily: bloomFonts.display, fontSize: 44, lineHeight: 48 },
  subtitle: { fontFamily: bloomFonts.regular, fontSize: 16, lineHeight: 23, marginBottom: 16 },
  error: { borderRadius: 18, padding: 12, overflow: "hidden" },
  notice: { gap: 8 },
  secondaryText: { fontFamily: bloomFonts.regular, fontSize: 14 },
  button: { minHeight: 54, borderRadius: 27, width: "100%", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  glassWrap: { width: "100%", borderRadius: 27, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.16, shadowRadius: 22 },
  glassButton: { minHeight: 54, alignItems: "center", justifyContent: "center" },
  fineRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, marginTop: 6 },
  secondaryButton: { backgroundColor: "transparent", borderWidth: 1 },
  disabled: { opacity: 0.6 },
  buttonText: { fontFamily: bloomFonts.semibold, fontSize: 16 },
  fine: { textAlign: "center", fontSize: 12.5, lineHeight: 17 },
});
