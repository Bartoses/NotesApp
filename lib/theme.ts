export type Theme = "light" | "dark" | "auto";
export const currentTheme = (): Theme => (localStorage.getItem("sb-theme") as Theme | null) ?? "light";

export function applyTheme(t: Theme) {
  localStorage.setItem("sb-theme", t);
  document.documentElement.dataset.theme = t;
}
