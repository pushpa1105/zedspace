import { describe, expect, it } from "vitest";

import { contrastReport, DEFAULT_THEME, parseTheme, themeVars } from "../theme";

describe("theme", () => {
  it("accepts a valid theme unchanged", () => {
    const theme = { ...DEFAULT_THEME, accentHue: 300, font: "serif", highContrast: true };
    expect(parseTheme(theme)).toEqual(theme);
  });

  it("repairs anything else instead of throwing (imports are untrusted)", () => {
    expect(parseTheme(null)).toEqual(DEFAULT_THEME);
    expect(parseTheme("x")).toEqual(DEFAULT_THEME);
    expect(
      parseTheme({ accentHue: 9999, accentChroma: -1, radius: "big", font: "comic" }),
    ).toEqual({ ...DEFAULT_THEME, accentHue: 360, accentChroma: 0.02 });
  });

  it("maps dials to CSS variables", () => {
    expect(
      themeVars({ ...DEFAULT_THEME, radius: 4, width: "wide", size: "large" }),
    ).toMatchObject({
      "--accent-h": "285",
      "--radius": "4px",
      "--doc-width": "60rem",
      "font-size": "18px",
    });
  });

  it("keeps the accent readable (AA) at every hue and strength the dials allow", () => {
    for (let hue = 0; hue < 360; hue += 15) {
      for (const accentChroma of [0.02, 0.1, 0.2]) {
        for (const { label, ratio } of contrastReport({
          ...DEFAULT_THEME,
          accentHue: hue,
          accentChroma,
        })) {
          expect(ratio, `${label} at hue ${hue}, chroma ${accentChroma}`).toBeGreaterThan(
            4.5,
          );
        }
      }
    }
  });
});
