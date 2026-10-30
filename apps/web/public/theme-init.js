// Applies the saved or system theme before first paint. This is an external file because the
// API's Content-Security-Policy forbids inline scripts.
(function () {
  var choice = "system";
  try {
    choice = localStorage.getItem("lotus.theme") || "system";
  } catch (error) {
    choice = "system";
  }
  var dark =
    choice === "dark" ||
    (choice !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
})();
