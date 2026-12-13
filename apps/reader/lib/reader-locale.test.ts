import { describe, expect, it } from "vitest";

import { localeTag, localize, normalizeReaderLocale } from "./reader-locale";

describe("reader locale", () => {
  it("defaults to English and respects explicit Polish", () => {
    expect(normalizeReaderLocale("pl")).toBe("pl");
    expect(normalizeReaderLocale(undefined)).toBe("en");
    expect(normalizeReaderLocale("de")).toBe("en");
  });

  it("keeps a supported English preference", () => {
    expect(normalizeReaderLocale("en")).toBe("en");
    expect(localeTag("en")).toBe("en-GB");
    expect(localize("en", "Ustawienia", "Settings")).toBe("Settings");
  });
});

