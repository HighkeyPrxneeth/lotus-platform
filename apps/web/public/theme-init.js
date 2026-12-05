// Applies the saved display settings before first paint (the theme, high contrast and large text),
// so a visitor never sees a flash of the default look while React loads. ThemeProvider
// (src/design/theme.tsx) keeps them up to date once the app starts, using the same storage keys.
// This is an external file because the API's Content-Security-Policy (the rules the server sends
// about what a page may run) forbids inline scripts.
(function () {
  var choice = "system";
  var contrast = null;
  var textSize = null;
  try {
    choice = localStorage.getItem("lotus.theme") || "system";
    contrast = localStorage.getItem("lotus.contrast");
    textSize = localStorage.getItem("lotus.text-size");
  } catch (error) {
    // Some private browsing modes block storage; fall back to the defaults.
    choice = "system";
  }
  var dark =
    choice === "dark" ||
    (choice !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  // color-scheme tells the browser to draw its own parts (scrollbars, form controls) to match.
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  if (contrast === "more") document.documentElement.dataset.contrast = "more";
  if (textSize === "large") document.documentElement.dataset.text = "large";
})();
