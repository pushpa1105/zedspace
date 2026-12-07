/**
 * The theme a person can edit: a handful of dials that feed the design tokens in
 * `app/globals.css`. Lightness is never a dial, which is what keeps every combination
 * readable; `contrastReport` proves it for the current choice.
 */
export interface Theme {
  /** Accent hue, 0–360. */
  accentHue: number;
  /** Accent strength (OKLCH chroma), 0.02–0.2. */
  accentChroma: number;
  /** Hue of the paper and ink neutrals, 0–360. */
  neutralHue: number;
  /** Corner radius in px, 0–16. */
  radius: number;
  font: "sans" | "serif" | "mono";
  size: "compact" | "default" | "large";
  width: "narrow" | "default" | "wide" | "full";
  /** Stronger borders and secondary text. */
  highContrast: boolean;
}

export const DEFAULT_THEME: Theme = {
  accentHue: 285,
  accentChroma: 0.2,
  neutralHue: 286,
  radius: 10,
  font: "sans",
  size: "default",
  width: "default",
  highContrast: false,
};

const FONTS = {
  sans: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
  serif: "ui-serif, Georgia, Cambria, serif",
  mono: "var(--font-geist-mono), ui-monospace, monospace",
};
const SIZES = { compact: "14px", default: "16px", large: "18px" };
const WIDTHS = { narrow: "38rem", default: "46rem", wide: "60rem", full: "100%" };

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
const pick = <T extends string>(
  value: unknown,
  options: Record<T, string>,
  fallback: T,
) => (typeof value === "string" && value in options ? (value as T) : fallback);

/** Turns anything (an imported file, old storage) into a valid theme. Never throws. */
export function parseTheme(input: unknown): Theme {
  const raw = (input && typeof input === "object" ? input : {}) as Record<
    string,
    unknown
  >;
  const d = DEFAULT_THEME;
  return {
    accentHue: clamp(raw.accentHue, 0, 360, d.accentHue),
    accentChroma: clamp(raw.accentChroma, 0.02, 0.2, d.accentChroma),
    neutralHue: clamp(raw.neutralHue, 0, 360, d.neutralHue),
    radius: clamp(raw.radius, 0, 16, d.radius),
    font: pick(raw.font, FONTS, d.font),
    size: pick(raw.size, SIZES, d.size),
    width: pick(raw.width, WIDTHS, d.width),
    highContrast: raw.highContrast === true,
  };
}

/** The CSS custom properties a theme sets on <html>. */
export function themeVars(theme: Theme): Record<string, string> {
  return {
    "--accent-h": String(theme.accentHue),
    "--accent-c": String(theme.accentChroma),
    "--neutral-h": String(theme.neutralHue),
    "--radius": `${theme.radius}px`,
    "--font-body": FONTS[theme.font],
    "--doc-width": WIDTHS[theme.width],
    "font-size": SIZES[theme.size],
  };
}

/** Relative luminance (WCAG) of an OKLCH colour, clipped to sRGB. */
function luminance(l: number, c: number, hue: number): number {
  const h = (hue * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clip = (x: number) => Math.min(1, Math.max(0, x));
  return (
    0.2126 * clip(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S) +
    0.7152 * clip(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S) +
    0.0722 * clip(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S)
  );
}
const ratio = (x: number, y: number) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);

/**
 * Contrast of the accent against the text placed on it and the surface behind it, in both
 * modes. The lightness values mirror `globals.css`. WCAG AA for text needs 4.5.
 */
export function contrastReport(theme: Theme): { label: string; ratio: number }[] {
  const accent = (l: number) => luminance(l, theme.accentChroma, theme.accentHue);
  return [
    { label: "Button text, light", ratio: ratio(accent(0.5), luminance(0.99, 0, 0)) },
    { label: "Accent on page, light", ratio: ratio(accent(0.5), luminance(0.995, 0, 0)) },
    {
      label: "Button text, dark",
      ratio: ratio(accent(0.74), luminance(0.18, 0.02, theme.accentHue)),
    },
    { label: "Accent on page, dark", ratio: ratio(accent(0.74), luminance(0.2, 0, 0)) },
  ];
}
