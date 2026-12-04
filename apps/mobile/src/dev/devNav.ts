/**
 * Dev-only remote control for checking screens on a real phone from a
 * machine that can't tap it. Edit these on the Metro host and Fast Refresh
 * navigates. Ignored outside __DEV__; keep both null in the repository.
 */
export const DEV_ROUTE: string | null = null;
export const DEV_THEME: "light" | "dark" | "system" | null = null;
export const DEV_ACTION: "focus-composer" | "open-action" | "preview-signin" | "open-period" | null = null;
