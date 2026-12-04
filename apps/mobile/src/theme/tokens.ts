/**
 * Bloom v2 palette. Phase colours share one lightness/chroma band (OKLCH
 * L≈0.66-0.78, C≈0.07-0.12) and differ only in hue, so they sit together
 * without fighting. Text/action pairs keep WCAG AA (accent on white 5.15:1,
 * dark accent on ink 8.5:1). Input outlines are unchanged from CB-07.
 */
export const phaseKeys = ["menstruation", "follicular", "ovulation", "luteal"] as const;
export type PhaseKey = (typeof phaseKeys)[number];

export const mobileColors = {
  light: {
    background: "#FAF5F0",
    surface: "#FFFDFB",
    foreground: "#1B1C2E",
    muted: "#565769",
    faint: "#8C8D9C",
    accent: "#B14F45",
    accentInk: "#A34943",
    border: "#EADFD6",
    highlight: "#F5E4DF",
    glass: "rgba(255, 253, 251, 0.82)",
    onAccent: "#FFFFFF",
    rim: "rgba(255, 255, 255, 0.92)",
    rimSoft: "rgba(255, 255, 255, 0.3)",
    outline: "#D7B6AA",
    controlBorder: "#9B776B",
    sage: "#4C6753",
    sageSurface: "#E6EEE4",
    online: "#3E9B5C",
    dockTint: "rgba(255, 255, 255, 0.14)",
    dockSelection: "rgba(177, 79, 69, 0.10)",
    lens: "rgba(255, 255, 255, 0.34)",
    tab: "rgba(27, 28, 46, 0.72)",
    sheet: "rgba(255, 253, 251, 0.9)",
    scrim: "rgba(10, 10, 20, 0.22)",
    reflection: ["rgba(255,255,255,0.55)", "rgba(255,255,255,0.03)", "rgba(255,255,255,0.18)"] as const,
    atmosphere: ["#F6E2DC", "#FAF5F0", "#ECE5F2"] as const,
    phase: { menstruation: "#D2736E", follicular: "#85B18E", ovulation: "#DBB06B", luteal: "#9A87BC" },
    /** Readable phase colour for text and outlines (AA on the light background). */
    phaseInk: { menstruation: "#A34943", follicular: "#4A7454", ovulation: "#8A6420", luteal: "#65558C" },
    noticeBackground: "#FEF3C7",
    noticeForeground: "#713F12",
    // Prototype surfaces (docs/design/2026-12-04-mobile-app-prototype.html)
    card: "rgba(255, 253, 251, 0.84)",
    toggleOff: "rgba(120, 120, 128, 0.2)",
    rule: "rgba(120, 90, 70, 0.14)",
    paper2: "#F3EAE2",
    accentSoft: "rgba(210, 115, 110, 0.13)",
    menInk: "#A34943",
    bubbleMine: "#1B1C2E",
    onBubbleMine: "#FAF5F0",
  },
  dark: {
    background: "#11121D",
    surface: "#1E1F2F",
    foreground: "#F4ECE6",
    muted: "#BDB4B2",
    faint: "#85808A",
    accent: "#F19F91",
    accentInk: "#F2A7A0",
    border: "#30314A",
    highlight: "#3A2A30",
    glass: "rgba(30, 31, 47, 0.86)",
    onAccent: "#161729",
    rim: "rgba(255, 255, 255, 0.4)",
    rimSoft: "rgba(255, 255, 255, 0.08)",
    outline: "#795D62",
    controlBorder: "#A88791",
    sage: "#C4D4BB",
    sageSurface: "#243026",
    online: "#5CC27D",
    dockTint: "rgba(40, 42, 62, 0.28)",
    dockSelection: "rgba(241, 159, 145, 0.14)",
    lens: "rgba(255, 255, 255, 0.1)",
    tab: "rgba(244, 236, 230, 0.72)",
    sheet: "rgba(30, 31, 47, 0.92)",
    scrim: "rgba(0, 0, 0, 0.4)",
    reflection: ["rgba(255,236,226,0.22)", "rgba(255,236,226,0.01)", "rgba(255,236,226,0.08)"] as const,
    atmosphere: ["#2E2230", "#11121D", "#24203A"] as const,
    phase: { menstruation: "#E18883", follicular: "#97BC9D", ovulation: "#E4BD81", luteal: "#AB9BCB" },
    phaseInk: { menstruation: "#F2A7A0", follicular: "#AFD3B5", ovulation: "#EFCB92", luteal: "#C4B7E2" },
    noticeBackground: "#713F12",
    noticeForeground: "#FFF7ED",
    card: "rgba(30, 31, 47, 0.78)",
    toggleOff: "rgba(120, 120, 128, 0.36)",
    rule: "rgba(255, 255, 255, 0.08)",
    paper2: "#191A29",
    accentSoft: "rgba(225, 140, 130, 0.16)",
    menInk: "#F2A7A0",
    bubbleMine: "#F4ECE6",
    onBubbleMine: "#11121D",
  },
} as const;

export type MobilePalette = typeof mobileColors.light | typeof mobileColors.dark;

/**
 * Mood fields: an analogous trio around each phase hue at low chroma. The
 * first field is "you", the second is your partner, the third is ambient.
 */
export const moodPalettes = {
  menstruation: ["#DA827F", "#B67594", "#E4B196"],
  follicular: ["#E6BB96", "#A3C9AA", "#E9B5B5"],
  ovulation: ["#E8C586", "#E79C7E", "#E3ACC0"],
  luteal: ["#AC9AD0", "#8091BE", "#D4A9C0"],
  neutral: ["#E1A79D", "#AA9DC5", "#DABFA2"],
} as const;

export type MoodKey = keyof typeof moodPalettes;
