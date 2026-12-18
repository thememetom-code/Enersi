/**
 * The four colour themes from the design mockups. All colours live here; status colours
 * (green, amber, red) are the same in every theme and live in globals.css.
 */
export const THEMES = {
  navy: { sidebar: "#0B1B33", sidebarHover: "#13284A", sidebarBorder: "#22385C", sidebarText: "#C7D0DD", sidebarMuted: "#8FA0B8", primary: "#1F4ED8", primaryHover: "#1639A8", primarySoft: "#EFF4FF", ring: "#D1E0FF", bg: "#F4F6F9", brand: "#F5B700", brandInk: "#0B1B33", sidebarLight: false },
  green: { sidebar: "#0F2E26", sidebarHover: "#163E33", sidebarBorder: "#24503F", sidebarText: "#C9DDD5", sidebarMuted: "#A7C4BA", primary: "#0E7C66", primaryHover: "#0A6352", primarySoft: "#E7F5F1", ring: "#BFE6DA", bg: "#F3F6F4", brand: "#F5B700", brandInk: "#0F2E26", sidebarLight: false },
  graphite: { sidebar: "#18181B", sidebarHover: "#27272A", sidebarBorder: "#3F3F46", sidebarText: "#D4D4D8", sidebarMuted: "#A1A1AA", primary: "#C2410C", primaryHover: "#9A3412", primarySoft: "#FFF1E8", ring: "#FED7AA", bg: "#F5F5F4", brand: "#EA580C", brandInk: "#FFFFFF", sidebarLight: false },
  violet: { sidebar: "#FFFFFF", sidebarHover: "#EEF2FF", sidebarBorder: "#E4E7EC", sidebarText: "#344054", sidebarMuted: "#5D6B82", primary: "#4F46E5", primaryHover: "#4338CA", primarySoft: "#EEF2FF", ring: "#C7D2FE", bg: "#F7F7FB", brand: "#4F46E5", brandInk: "#FFFFFF", sidebarLight: true },
} as const;

export type ThemeName = keyof typeof THEMES;

export function themeStyle(name: ThemeName): Record<string, string> {
  const t = THEMES[name] ?? THEMES.navy;
  return {
    "--sidebar": t.sidebar, "--sidebar-hover": t.sidebarHover, "--sidebar-border": t.sidebarBorder,
    "--sidebar-text": t.sidebarText, "--sidebar-muted": t.sidebarMuted, "--sidebar-active-text": t.sidebarLight ? "#FFFFFF" : "#FFFFFF",
    "--sidebar-strong": t.sidebarLight ? "#101828" : "#FFFFFF",
    "--primary": t.primary, "--primary-hover": t.primaryHover, "--primary-soft": t.primarySoft, "--ring": t.ring,
    "--bg": t.bg, "--brand": t.brand, "--brand-ink": t.brandInk,
  };
}
