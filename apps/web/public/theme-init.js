// Applies the saved or system theme before first paint, so a dark-mode visitor never sees a flash
// of the light page while React loads. This is an external file because the API's
// Content-Security-Policy (the rules the server sends about what a page may run) forbids inline
// scripts. Only the theme is set here; ThemeProvider (src/design/theme.tsx) applies the contrast
// and text size settings once the app starts.
(function () {
  var choice = "system";
  try {
    choice = localStorage.getItem("lotus.theme") || "system";
  } catch (error) {
    // Some private browsing modes block storage; fall back to the system setting.
    choice = "system";
  }
  var dark =
    choice === "dark" ||
    (choice !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  // color-scheme tells the browser to draw its own parts (scrollbars, form controls) to match.
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
})();
