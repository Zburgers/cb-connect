import { moodPalettes, phaseKeys, type MoodKey, type PhaseKey } from "../theme/tokens";

/**
 * The mood background: three soft fields (you, your partner, ambient) that
 * drift behind every screen. The phase picks the colours and tempo; partner
 * presence raises the intensity and pulls the two personal fields together.
 */
const BASE_INTENSITY: Record<MoodKey, number> = {
  menstruation: 0.5,
  follicular: 0.55,
  ovulation: 0.62,
  luteal: 0.55,
  neutral: 0.45,
};

const DRIFT_MS: Record<MoodKey, number> = {
  menstruation: 22_000,
  follicular: 17_000,
  ovulation: 12_000,
  luteal: 19_000,
  neutral: 20_000,
};

export const TOGETHER_BOOST = 0.28;
export const BREATH_MS = 4_800;
export const JOIN_MS = 2_400;

export type MoodPresentation = Readonly<{
  key: MoodKey;
  colors: readonly [string, string, string];
  aloneOpacity: number;
  togetherOpacity: number;
  driftMs: number;
}>;

export function toPhaseKey(value: unknown): PhaseKey | null {
  return phaseKeys.find((phase) => phase === value) ?? null;
}

export function getMoodPresentation(phase: PhaseKey | null, dark: boolean): MoodPresentation {
  const key: MoodKey = phase ?? "neutral";
  const scale = dark ? 0.8 : 1;
  return {
    key,
    colors: moodPalettes[key],
    aloneOpacity: BASE_INTENSITY[key] * scale,
    togetherOpacity: Math.min(1, (BASE_INTENSITY[key] + TOGETHER_BOOST) * scale),
    driftMs: DRIFT_MS[key],
  };
}

/** Phase that the dashboard already exposes to this viewer; never guessed. */
export function phaseFromDashboard(data: {
  cycleStateV1?: { phase?: unknown } | null;
  cycleInfo?: { phase?: unknown } | null;
} | null | undefined): PhaseKey | null {
  // An exposed cycle state is authoritative: a paused/late state keeps the neutral mood.
  if (data?.cycleStateV1) return toPhaseKey(data.cycleStateV1.phase);
  return toPhaseKey(data?.cycleInfo?.phase);
}

/** Vertical loop runs on an unrelated period so paths never repeat in a straight line. */
export const MOOD_Y_RATIO = 1.43;

/**
 * Where each field lives and roams, as fractions of the screen. `path` is
 * [xFrom, xTo, yFrom, yTo]; `joinX/joinY` pull you and your partner together.
 */
export const MOOD_FIELDS = [
  { key: "you", x: 0.12, y: 0.12, path: [-0.12, 0.3, -0.05, 0.42], joinX: 0.2, joinY: 0.06, opacity: 1 },
  { key: "partner", x: 0.9, y: 0.34, path: [0.12, -0.28, 0.3, -0.24], joinX: -0.26, joinY: -0.1, opacity: 1 },
  { key: "ambient", x: 0.4, y: 0.9, path: [-0.22, 0.26, 0.06, -0.36], joinX: 0, joinY: 0, opacity: 0.7 },
] as const;
