// OpenAI-Codex: keep preview theme in memory only.
import { writable, get } from "svelte/store";
export type Theme = "light" | "dark" | "system";
export const theme = writable<Theme>("dark");
const media = matchMedia("(prefers-color-scheme: dark)");
function apply(value: Theme) {
  document.documentElement.classList.toggle("dark", value === "dark" || (value === "system" && media.matches));
}
theme.subscribe(apply);
media.addEventListener("change", () => apply(get(theme)));
export function cycleTheme() {
  theme.update(value => value === "light" ? "dark" : value === "dark" ? "system" : "light");
}
