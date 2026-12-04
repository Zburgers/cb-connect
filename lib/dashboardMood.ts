/**
 * Mood for the dashboard shell background. The web UI stays as it is; only
 * the home dashboard now follows the viewer's real phase (instead of a
 * hardcoded "follicular") and deepens when both partners are online.
 * Other pages keep the calm default.
 */
export type ShellPhase = "menstruation" | "follicular" | "ovulation" | "luteal";
export type ShellIntensity = "soft" | "medium" | "heavy";

const PHASES: readonly ShellPhase[] = ["menstruation", "follicular", "ovulation", "luteal"];
const DEFAULT_PHASE: ShellPhase = "follicular";

function toPhase(value: unknown): ShellPhase | null {
  return PHASES.find((phase) => phase === value) ?? null;
}

export function resolveShellMood({ pathname, data, partnerPresent }: {
  pathname: string | null;
  data: { cycleStateV1?: { phase?: unknown } | null; cycleInfo?: { phase?: unknown } | null } | null | undefined;
  partnerPresent: boolean;
}): { phase: ShellPhase; intensity: ShellIntensity } {
  if (pathname !== "/dashboard") return { phase: DEFAULT_PHASE, intensity: "medium" };
  // An exposed cycle state is authoritative, so paused/late states never borrow a calendar guess.
  const phase = data?.cycleStateV1 ? toPhase(data.cycleStateV1.phase) : toPhase(data?.cycleInfo?.phase);
  return { phase: phase ?? DEFAULT_PHASE, intensity: partnerPresent ? "heavy" : "medium" };
}
