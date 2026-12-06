// Tests for public/theme-init.js, the script that applies saved display settings before React
// starts, so the first paint already looks the way the person chose.
import { afterEach, describe, expect, it } from "vitest";
import script from "../../public/theme-init.js?raw";

const runThemeInit = () => new Function(script)();

describe("theme-init.js", () => {
  afterEach(() => {
    localStorage.clear();
    const root = document.documentElement;
    delete root.dataset.theme;
    delete root.dataset.contrast;
    delete root.dataset.text;
  });

  it("applies saved high contrast and large text before the app starts", () => {
    localStorage.setItem("lotus.contrast", "more");
    localStorage.setItem("lotus.text-size", "large");
    runThemeInit();
    expect(document.documentElement.dataset.contrast).toBe("more");
    expect(document.documentElement.dataset.text).toBe("large");
  });

  it("leaves contrast and text size at their defaults when nothing is saved", () => {
    runThemeInit();
    expect(document.documentElement.dataset.contrast).toBeUndefined();
    expect(document.documentElement.dataset.text).toBeUndefined();
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});
