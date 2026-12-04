import { useEffect, useState } from "react";
import { Alert, Pressable, Share, StyleSheet, TextInput, useColorScheme, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useAction, useMutation, useQuery } from "convex/react";
import { useAuth } from "@clerk/expo";
import type { FunctionReturnType } from "convex/server";
import * as Clipboard from "expo-clipboard";
import { api } from "../../convex/api";
import { mobileColors } from "../../theme/tokens";
import { bloomFonts } from "../../theme/typography";
import { BloomScreen } from "../../components/BloomScreen";
import { BloomSheet } from "../../components/BloomSheet";
import { Card, CardBody, Eyebrow, GroupLabel, ListRow, PillButton, Title, Toggle } from "../../ui/bloom";
import { BloomText as Text } from "../../components/BloomText";
import { BloomLocket } from "../../components/BloomLocket";
import type { AccessState } from "../../navigation/accessResolver";
import { canLoadPartnerCycleProjection, canRenderPartnerViews, type CoupleRole } from "./partnerAccess";
import { DateField } from "../logging/DateField";
import { lastHereLabel } from "../home/usePartnerPresent";
import { getFreshPairingCode, normalizeNickname, normalizePairingCode, syncPartnerDrafts } from "./partnerDetails";

type CoupleStatus = FunctionReturnType<typeof api.queries.couples.getCoupleStatus>;
type GuardState = FunctionReturnType<typeof api.queries.mobileAccess.getGuardState>;
type ActiveCoupleStatus = CoupleStatus & { relationshipGeneration: string };

function hasRelationshipGeneration(couple: CoupleStatus | undefined): couple is ActiveCoupleStatus {
  return typeof couple?.relationshipGeneration === "string" && couple.relationshipGeneration.length > 0;
}

export function PartnerControls({
  access,
  role,
  couple,
  guard,
  isActive,
  revoking,
  onRevokeStart,
  onRevokeFailure,
}: {
  access: AccessState;
  role: CoupleRole | null;
  couple: CoupleStatus | undefined;
  guard: GuardState | undefined;
  isActive: boolean;
  revoking: boolean;
  onRevokeStart: () => void;
  onRevokeFailure: () => void;
}): React.JSX.Element {
  const dark = useColorScheme() === "dark";
  const activeView = canRenderPartnerViews(access, role, isActive, revoking) &&
    guard?.couple?.isLinked === true && guard.couple.role === role;

  if (revoking) {
    return <Message text="Revoking partner access…" dark={dark} />;
  }
  if (activeView && role && hasRelationshipGeneration(couple)) {
    return <ActivePartnerView key={couple.relationshipGeneration} role={role} couple={couple} dark={dark} onRevokeStart={onRevokeStart} onRevokeFailure={onRevokeFailure} />;
  }
  if (couple?.status === "active") {
    return <Message text="Refreshing relationship access…" dark={dark} />;
  }
  if (couple === undefined || guard === undefined) {
    return <Message text="Checking relationship access…" dark={dark} />;
  }
  if (!role) return <Message text="Complete account setup before pairing." dark={dark} />;

  return <PairingControls role={role} couple={couple} dark={dark} />;
}

function PairingControls({
  role,
  couple,
  dark,
}: {
  role: CoupleRole;
  couple: CoupleStatus;
  dark: boolean;
}): React.JSX.Element {
  const palette = dark ? mobileColors.dark : mobileColors.light;
  const { signOut } = useAuth();
  const generateCode = useAction(api.mutations.couples.generatePairingCode);
  const linkWithCode = useMutation(api.mutations.couples.linkPartnerWithCode);
  const [code, setCode] = useState("");
  const [generatedCode, setGeneratedCode] = useState<{ code: string; expiresAt: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const generatedCodeExpiry = generatedCode?.expiresAt;
  const serverCodeExpiry = couple.activePairingCode?.expiresAt;

  useEffect(() => {
    const nextExpiry = [generatedCodeExpiry, serverCodeExpiry]
      .filter((expiry): expiry is number => expiry !== undefined && expiry > now)
      .sort((left, right) => left - right)[0];
    if (nextExpiry === undefined) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1, nextExpiry - Date.now() + 1));
    return () => clearTimeout(timer);
  }, [generatedCodeExpiry, now, serverCodeExpiry]);

  async function createCode() {
    setBusy(true);
    setMessage(null);
    try {
      const result = await generateCode({});
      setGeneratedCode(result);
    } catch {
      setMessage("A pairing code could not be created. Try again later.");
    } finally {
      setBusy(false);
    }
  }

  async function joinCouple() {
    setBusy(true);
    setMessage(null);
    try {
      const normalizedCode = normalizePairingCode(code);
      if (!normalizedCode) {
        setMessage("Enter a valid 6 or 12 character pairing code.");
        return;
      }
      const result = await linkWithCode({ code: normalizedCode });
      if (result.success) setCode("");
      else setMessage(result.error);
    } catch {
      setMessage("The pairing request could not be completed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const activePairingCode = getFreshPairingCode(generatedCode, couple.activePairingCode, now);
  const pairingCode = activePairingCode?.code;
  const pairingExpiresAt = activePairingCode?.expiresAt;
  const pairingCodeExpired = [generatedCodeExpiry, serverCodeExpiry].some((expiry) => expiry !== undefined && expiry <= now);
  async function copyPairingCode() {
    const freshCode = getFreshPairingCode(generatedCode, couple.activePairingCode, Date.now());
    if (!freshCode) {
      setNow(Date.now());
      setMessage("Pairing code expired. Create a new one to invite your partner.");
      return;
    }
    try {
      await Clipboard.setStringAsync(freshCode.code);
      setMessage("Pairing code copied.");
    } catch {
      setMessage("Could not copy the pairing code. You can select it to copy manually.");
    }
  }
  async function sharePairingCode() {
    const freshCode = getFreshPairingCode(generatedCode, couple.activePairingCode, Date.now());
    if (!freshCode) {
      setNow(Date.now());
      setMessage("Pairing code expired. Create a new one to invite your partner.");
      return;
    }
    try {
      await Share.share({ message: `Join me on CB Connect! Use pairing code: ${freshCode.code}` }, { dialogTitle: "Share pairing code" });
    } catch {
      setMessage("Could not open the share menu. Copy the code to share it.");
    }
  }
  return (
    <BloomScreen palette={palette}>
      <View style={styles.heading}>
        <Eyebrow palette={palette}>Your shared space</Eyebrow>
        <Title palette={palette} text={role === "primary" ? "Invite your " : "Join your "} italic="partner" />
        <CardBody palette={palette}>{role === "primary" ? "One private invitation, for one person. Tracking alone works too." : "Enter the code your partner shared with you."}</CardBody>
      </View>
      <BloomLocket />
      {role === "primary" ? (
        <Card palette={palette} style={styles.center}>
          {pairingCode ? <>
            <Eyebrow palette={palette}>Pairing code</Eyebrow>
            <Text accessibilityLabel="Pairing code" selectable style={[styles.code, { color: palette.foreground }]}>{pairingCode}</Text>
            {pairingExpiresAt ? <CardBody palette={palette}>Expires {new Date(pairingExpiresAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}</CardBody> : null}
            <View style={styles.actions}>
              <PillButton palette={palette} kind="ghost" label="Copy" accessibilityLabel="Copy pairing code" onPress={() => void copyPairingCode()} />
              <PillButton palette={palette} label="Share" accessibilityLabel="Share pairing code" onPress={() => void sharePairingCode()} />
            </View>
          </> : <CardBody palette={palette} style={styles.centerText}>Create a code and send it to your partner. It works once and expires soon.</CardBody>}
          {pairingCodeExpired ? <Text accessibilityRole="alert" style={[styles.note, { color: palette.muted }]}>That code expired. Create a new one.</Text> : null}
          <PillButton palette={palette} kind={pairingCode ? "ghost" : "solid"} label={busy ? "Creating…" : pairingCode ? "New code" : "Create pairing code"} accessibilityLabel={busy ? "Creating pairing code" : pairingCode ? "Create a new pairing code" : "Create pairing code"} disabled={busy} onPress={() => void createCode()} grow={false} style={styles.wide} />
        </Card>
      ) : (
        <Card palette={palette}>
          <TextInput
            accessibilityLabel="Partner pairing code"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={14}
            autoComplete="off"
            textContentType="none"
            onChangeText={setCode}
            placeholder="Pairing code"
            placeholderTextColor={palette.faint}
            style={[styles.codeInput, { color: palette.foreground, borderColor: palette.rule, backgroundColor: palette.paper2 }]}
            value={code}
          />
          <PillButton palette={palette} label={busy ? "Connecting…" : "Connect"} accessibilityLabel={busy ? "Connecting" : "Connect with code"} disabled={busy || !code.trim()} onPress={() => void joinCouple()} grow={false} style={styles.wide} />
        </Card>
      )}
      {message ? <Text accessibilityRole="alert" style={[styles.note, { color: palette.accentInk }]}>{message}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={busy ? "Please wait" : "Sign out"} disabled={busy} onPress={() => {
        setBusy(true);
        setMessage(null);
        void signOut().catch(() => setMessage("Unable to sign out. Try again.")).finally(() => setBusy(false));
      }} style={styles.quietLink}><Text style={[styles.quietText, { color: palette.faint }]}>Sign out</Text></Pressable>
    </BloomScreen>
  );
}

function ActivePartnerView({
  role,
  couple,
  dark,
  onRevokeStart,
  onRevokeFailure,
}: {
  role: CoupleRole;
  couple: ActiveCoupleStatus;
  dark: boolean;
  onRevokeStart: () => void;
  onRevokeFailure: () => void;
}): React.JSX.Element {
  const palette = dark ? mobileColors.dark : mobileColors.light;
  const [error, setError] = useState<string | null>(null);
  const [sharingBusy, setSharingBusy] = useState(false);
  const sharing = useMutation(api.mutations.couples.updateSharingSettings);
  const revoke = useMutation(api.mutations.couples.revokePartnerAccess);
  const updateConnectedSinceDate = useMutation(api.mutations.couples.updateConnectedSinceDate);
  const updatePartnerNickname = useMutation(api.mutations.couples.updatePartnerNickname);
  const [detailsBusy, setDetailsBusy] = useState(false);
  const [sheet, setSheet] = useState<"nickname" | "date" | null>(null);
  const router = useRouter();
  const [detailsMessage, setDetailsMessage] = useState<string | null>(null);
  const [drafts, setDrafts] = useState({
    connectedSinceDate: couple.connectedSinceDate ?? "",
    partnerNickname: couple.partner?.nickname ?? "",
  });
  const settings = couple.sharingSettings;
  useEffect(() => {
    setDrafts((current) => syncPartnerDrafts(current, { connectedSinceDate: couple.connectedSinceDate ?? "" }));
  }, [couple.connectedSinceDate]);
  useEffect(() => {
    setDrafts((current) => syncPartnerDrafts(current, { partnerNickname: couple.partner?.nickname ?? "" }));
  }, [couple.partner?.nickname]);
  if (!settings) return <Message text="Refreshing sharing controls…" dark={dark} />;

  async function setSharing(key: "sharingPain" | "sharingPhase" | "sharingPeriodWrite", value: boolean) {
    if (sharingBusy) return;
    setSharingBusy(true);
    setError(null);
    try {
      await sharing({ [key]: value });
    } catch {
      setError("Sharing setting was not changed. Try again.");
    } finally {
      setSharingBusy(false);
    }
  }

  async function saveConnectedSinceDate() {
    if (detailsBusy) return;
    setDetailsBusy(true);
    setDetailsMessage(null);
    try {
      await updateConnectedSinceDate({ connectedSinceDate: drafts.connectedSinceDate });
      setDetailsMessage(drafts.connectedSinceDate ? "Relationship date saved." : "Relationship date cleared.");
    } catch {
      setDetailsMessage("Relationship date was not saved. Check the date and try again.");
    } finally {
      setDetailsBusy(false);
    }
  }

  async function savePartnerNickname() {
    const nickname = normalizeNickname(drafts.partnerNickname);
    if (nickname === null) {
      setDetailsMessage("Nickname must be 40 characters or fewer.");
      return;
    }
    if (detailsBusy) return;
    setDetailsBusy(true);
    setDetailsMessage(null);
    try {
      await updatePartnerNickname({ nickname });
      setDrafts((current) => syncPartnerDrafts(current, { partnerNickname: nickname }));
      setDetailsMessage(nickname ? "Private nickname saved." : "Private nickname cleared.");
    } catch {
      setDetailsMessage("Private nickname was not saved. Try again.");
    } finally {
      setDetailsBusy(false);
    }
  }

  function confirmRevoke() {
    Alert.alert("Revoke partner access?", "Your partner will lose access to shared cycle information and chat.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Revoke access",
        style: "destructive",
        onPress: () => {
          onRevokeStart();
          void revoke({}).catch(() => {
            onRevokeFailure();
            setError("Partner access was not revoked. Try again.");
          });
        },
      },
    ]);
  }

  const partnerName = couple.partner?.nickname || couple.partner?.displayName || couple.partner?.name || "Your partner";
  const sinceLabel = couple.connectedSinceDate ? new Date(`${couple.connectedSinceDate}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null;
  return (
    <BloomScreen palette={palette}>
      <View style={styles.topRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} onPress={() => router.canGoBack() ? router.back() : router.push("/(app)")} style={styles.back}>
          <Ionicons name="chevron-back" size={20} color={palette.accent} />
          <Text style={[styles.backText, { color: palette.accent }]}>Back</Text>
        </Pressable>
      </View>
      <View style={styles.hero}>
        <BloomLocket />
        <Title palette={palette} text={partnerName} size={30} style={styles.centerText} />
        <PresenceStatus dark={dark} />
        {couple.anniversary ? <Text style={[styles.anniversary, { color: palette.accent }]}>{couple.anniversary.headline}</Text> : sinceLabel ? <Text style={[styles.anniversary, { color: palette.muted }]}>Together since {sinceLabel}</Text> : null}
      </View>

      <GroupLabel palette={palette}>You two</GroupLabel>
      <Card palette={palette} padded={false} style={styles.group}>
        <ListRow palette={palette} icon="create-outline" label="Nickname" sub="Only you see it" meta={couple.partner?.nickname || "Add"} onPress={() => setSheet("nickname")} />
        <ListRow palette={palette} icon="calendar-outline" label="Together since" sub="For anniversary moments" meta={sinceLabel ?? "Add"} onPress={() => setSheet("date")} last />
      </Card>
      {detailsMessage && !sheet ? <Text accessibilityLiveRegion="polite" style={[styles.note, { color: palette.muted }]}>{detailsMessage}</Text> : null}

      {role === "primary" ? <>
        <GroupLabel palette={palette}>{`What ${partnerName} can see`}</GroupLabel>
        <Card palette={palette} padded={false} style={styles.group}>
          <ListRow palette={palette} icon="calendar-outline" label="Phase and period timing" trailing={<Toggle palette={palette} accessibilityLabel="Cycle phase" value={settings.phase} disabled={sharingBusy} onValueChange={(value) => void setSharing("sharingPhase", value)} />} />
          <ListRow palette={palette} icon="pulse-outline" label="Pain check-ins" trailing={<Toggle palette={palette} accessibilityLabel="Pain details" value={settings.pain} disabled={sharingBusy} onValueChange={(value) => void setSharing("sharingPain", value)} />} />
          <ListRow palette={palette} icon="water-outline" label={`Let ${partnerName} log my period`} sub={settings.phase ? null : "Needs phase sharing on"} last
            trailing={<Toggle palette={palette} accessibilityLabel="Partner period logging" value={settings.periodWrite} disabled={sharingBusy || !settings.phase} onValueChange={(value) => void setSharing("sharingPeriodWrite", value)} />} />
        </Card>
      </> : <>
        <GroupLabel palette={palette}>{`What ${partnerName} shares`}</GroupLabel>
        <Card palette={palette} padded={false} style={styles.group}>
          <ListRow palette={palette} icon="calendar-outline" label="Phase and period timing" meta={settings.phase ? "Shared" : "Private"} />
          <ListRow palette={palette} icon="pulse-outline" label="Pain check-ins" meta={settings.pain ? "Shared" : "Private"} />
          <ListRow palette={palette} icon="water-outline" label="You can log their period" meta={settings.periodWrite ? "Yes" : "No"} last />
        </Card>
        <PartnerCycleSummary role={role} sharingPhase={settings.phase} dark={dark} />
      </>}
      {error ? <Text accessibilityRole="alert" style={[styles.note, { color: palette.accentInk }]}>{error}</Text> : null}
      {role === "primary" ? <Pressable accessibilityRole="button" accessibilityLabel="Revoke partner access" onPress={confirmRevoke} style={styles.quietLink}>
        <Text style={[styles.quietText, { color: palette.accent }]}>Disconnect from {partnerName}</Text>
      </Pressable> : null}

      <BloomSheet visible={sheet === "nickname"} onClose={() => setSheet(null)} palette={palette} title="A private nickname" subtitle={`Only changes how ${couple.partner?.displayName || couple.partner?.name || "they"} appear for you.`}>
        <TextInput accessibilityLabel="Private partner nickname" editable={!detailsBusy} maxLength={40} autoFocus onChangeText={(partnerNickname) => setDrafts((current) => syncPartnerDrafts(current, { partnerNickname }))}
          placeholder={couple.partner?.name ?? "Partner name"} placeholderTextColor={palette.faint} value={drafts.partnerNickname}
          style={[styles.input, { color: palette.foreground, borderColor: palette.rule, backgroundColor: palette.card }]} />
        {detailsMessage ? <Text style={[styles.note, { color: palette.muted }]}>{detailsMessage}</Text> : null}
        <PillButton palette={palette} label={detailsBusy ? "Saving…" : "Save nickname"} disabled={detailsBusy} onPress={() => void savePartnerNickname().then(() => setSheet(null))} grow={false} style={styles.go} />
      </BloomSheet>
      <BloomSheet visible={sheet === "date"} onClose={() => setSheet(null)} palette={palette} title="Together since" subtitle="Used for anniversary moments in your shared space.">
        <DateField label="Relationship date" value={drafts.connectedSinceDate} onChange={(connectedSinceDate) => setDrafts((current) => syncPartnerDrafts(current, { connectedSinceDate }))} palette={palette} disabled={detailsBusy} clearable />
        {detailsMessage ? <Text style={[styles.note, { color: palette.muted }]}>{detailsMessage}</Text> : null}
        <PillButton palette={palette} label={detailsBusy ? "Saving…" : drafts.connectedSinceDate ? "Save relationship date" : "Clear relationship date"} disabled={detailsBusy} onPress={() => void saveConnectedSinceDate().then(() => setSheet(null))} grow={false} style={styles.go} />
      </BloomSheet>
    </BloomScreen>
  );
}

function PartnerCycleSummary({ role, sharingPhase, dark }: { role: CoupleRole; sharingPhase: boolean; dark: boolean }): React.JSX.Element {
  const palette = dark ? mobileColors.dark : mobileColors.light;
  const cycle = useQuery(
    api.queries.dashboard.getDashboardData,
    canLoadPartnerCycleProjection("partner", role, true, sharingPhase) ? {} : "skip",
  );
  const projection = cycle?.cycleStateV1;
  const status = projection && typeof projection.status === "string"
    ? projection.status.replaceAll("_", " ")
    : null;
  const phase = projection && "phase" in projection && projection.phase
    ? projection.phase
    : cycle?.cycleInfo?.phase ?? null;
  if (!sharingPhase || cycle === undefined || phase) return <></>;
  return <Text style={[styles.note, { color: palette.muted }]}>{cycle.message ?? status ?? "No shared update is available."}</Text>;
}

function PresenceStatus({ dark }: { dark: boolean }): React.JSX.Element {
  const palette = dark ? mobileColors.dark : mobileColors.light;
  const presence = useQuery(api.queries.presence.getPartnerPresence, {});

  const label = presence === undefined
    ? "Checking recent activity…"
    : presence?.isPresent
      ? "Recently active"
      : lastHereLabel(presence?.lastSeen) ?? "Not here recently";
  return <Text accessibilityLabel={`Partner activity: ${label}`} style={[styles.presence, { color: presence?.isPresent ? palette.online : palette.muted }]}>{presence?.isPresent ? "● Here now" : label}</Text>;
}

function Message({ text, dark }: { text: string; dark: boolean }): React.JSX.Element {
  const palette = dark ? mobileColors.dark : mobileColors.light;
  return <BloomScreen palette={palette}><Text style={[styles.note, { color: palette.muted, marginTop: 24 }]}>{text}</Text></BloomScreen>;
}

const styles = StyleSheet.create({
  heading: { gap: 4, marginTop: 6 },
  topRow: { minHeight: 36, justifyContent: "center", marginTop: 4 },
  back: { flexDirection: "row", alignItems: "center", gap: 1 },
  backText: { fontFamily: bloomFonts.semibold, fontSize: 15, lineHeight: 20 },
  hero: { alignItems: "center", gap: 6 },
  center: { alignItems: "center", gap: 10 },
  centerText: { textAlign: "center" },
  presence: { fontFamily: bloomFonts.medium, fontSize: 13.5, lineHeight: 18 },
  anniversary: { fontFamily: bloomFonts.semibold, fontSize: 13.5, lineHeight: 18 },
  group: { paddingHorizontal: 14, paddingVertical: 2 },
  actions: { flexDirection: "row", gap: 8, alignSelf: "stretch" },
  wide: { alignSelf: "stretch", minHeight: 48, borderRadius: 24 },
  go: { minHeight: 50, borderRadius: 25 },
  code: { fontFamily: bloomFonts.display, fontSize: 38, lineHeight: 44, letterSpacing: 6 },
  codeInput: { fontFamily: bloomFonts.semibold, fontSize: 22, letterSpacing: 4, textAlign: "center", minHeight: 58, borderWidth: 1, borderRadius: 18, marginBottom: 12 },
  input: { fontFamily: bloomFonts.regular, fontSize: 15.5, minHeight: 50, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14 },
  note: { fontFamily: bloomFonts.medium, fontSize: 13.5, lineHeight: 19, textAlign: "center" },
  quietLink: { alignSelf: "center", paddingVertical: 12 },
  quietText: { fontFamily: bloomFonts.semibold, fontSize: 14, lineHeight: 19 },
});
