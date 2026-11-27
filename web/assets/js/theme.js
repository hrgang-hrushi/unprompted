// Theme: "system" | "light" | "dark". The inline script in <head> applies the saved
// choice before first paint; this module handles changes afterwards.
import { $ } from "./util.js";
import { emit } from "./store.js";

const ORDER = ["system", "light", "dark"];
const ICONS = { system: "monitor", light: "sun", dark: "moon" };
export const THEME_LABELS = { system: "Match system", light: "Light", dark: "Dark" };

export function getTheme() {
  // Stored as a plain string (not JSON) so the tiny head script can read it.
  let t = "system";
  try { t = localStorage.getItem("unprompted.theme") || "system"; } catch { /* ignore */ }
  return ORDER.includes(t) ? t : "system";
}

export function setTheme(t) {
  if (!ORDER.includes(t)) t = "system";
  try { localStorage.setItem("unprompted.theme", t); } catch { /* ignore */ }
  const root = document.documentElement;
  if (t === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", t);
  syncThemeUI();
  emit("theme", t);
}

export function cycleTheme() {
  const next = ORDER[(ORDER.indexOf(getTheme()) + 1) % ORDER.length];
  setTheme(next);
  return next;
}

export function syncThemeUI() {
  const t = getTheme();
  const use = $("[data-theme-icon]");
  if (use) use.setAttribute("href", "#i-" + ICONS[t]);
  const btn = $('[data-action="theme"]');
  if (btn) {
    const next = ORDER[(ORDER.indexOf(t) + 1) % ORDER.length];
    btn.setAttribute("aria-label", `Theme: ${THEME_LABELS[t]}. Switch to ${THEME_LABELS[next].toLowerCase()}`);
    btn.title = `Theme: ${THEME_LABELS[t]}`;
  }
}
