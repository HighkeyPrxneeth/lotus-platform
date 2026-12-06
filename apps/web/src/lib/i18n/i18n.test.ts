// Tests that every language defines every message, and that placeholders are filled.
import { describe, expect, it } from "vitest";
import { catalogs, LANGUAGES, t, type Language } from ".";
import { en } from "./messages/en";

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
const languages = Object.keys(LANGUAGES) as Language[];

describe("message catalogs", () => {
  it.each(languages)("%s defines every key with non-empty text", (language) => {
    expect(Object.keys(catalogs[language]).sort()).toEqual(Object.keys(en).sort());
    for (const text of Object.values(catalogs[language])) expect(text.trim()).not.toBe("");
  });

  it.each(languages)("%s keeps every placeholder", (language) => {
    for (const [key, text] of Object.entries(en))
      expect(placeholders(catalogs[language][key as keyof typeof en]), key).toEqual(
        placeholders(text),
      );
  });

  it("fills placeholders in the chosen language", () => {
    expect(t("lotLabel", "hi", { lot: "A1" })).toBe("लॉट A1");
    expect(t("lotLabel", "te", { lot: "A1" })).toBe("లాట్ A1");
  });
});
