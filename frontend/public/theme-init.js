// OpenAI-Codex: apply the theme before rendering the app.
(function () {
  try {
    const theme = localStorage.getItem("mmdl_theme") || "dark";
    if (theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches)) {
      document.documentElement.classList.add("dark");
    }
  } catch {
    document.documentElement.classList.add("dark");
  }
})();
