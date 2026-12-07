"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { saveTheme, useAppearance, useApplyAppearance } from "@/hooks/use-appearance";
import { type ThemePreference, useTheme } from "@/hooks/use-theme";
import { contrastReport, DEFAULT_THEME, parseTheme, type Theme } from "@/lib/theme";

/** Applies the saved theme to the document. Renders nothing. */
export function ApplyAppearance() {
  useApplyAppearance();
  return null;
}

const field = "h-9 rounded-md border border-input bg-transparent px-2 text-sm";
const CHOICES = {
  font: { sans: "Sans-serif", serif: "Serif", mono: "Monospace" },
  size: { compact: "Compact", default: "Default", large: "Large" },
  width: { narrow: "Narrow", default: "Default", wide: "Wide", full: "Full width" },
} as const;
const SLIDERS = [
  ["accentHue", "Accent colour", 0, 360, 1],
  ["accentChroma", "Accent strength", 0.02, 0.2, 0.01],
  ["neutralHue", "Background tint", 0, 360, 1],
  ["radius", "Corner radius", 0, 16, 1],
] as const;

/** The theme editor. Every change applies at once and is saved in this browser. */
export function AppearanceDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Appearance">
      <Editor />
    </Dialog>
  );
}

function Editor() {
  const theme = useAppearance();
  const { preference, setPreference } = useTheme();
  const [json, setJson] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const set = (patch: Partial<Theme>) => saveTheme({ ...theme, ...patch });
  const weakest = Math.min(...contrastReport(theme).map((check) => check.ratio));

  const importJson = () => {
    try {
      saveTheme(parseTheme(JSON.parse(json ?? "")));
      setJson(null);
      setInvalid(false);
    } catch {
      setInvalid(true);
    }
  };

  return (
    <div className="grid max-h-[70vh] gap-4 overflow-y-auto pr-1 text-sm">
      <label className="grid gap-1.5">
        <span className="font-medium">Mode</span>
        <select
          className={field}
          value={preference}
          onChange={(event) => setPreference(event.target.value as ThemePreference)}
        >
          <option value="system">Match my device</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>

      {SLIDERS.map(([key, label, min, max, step]) => (
        <label key={key} className="grid gap-1.5">
          <span className="flex justify-between font-medium">
            {label}
            <output className="font-normal text-muted-foreground">{theme[key]}</output>
          </span>
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={theme[key]}
            onChange={(event) => set({ [key]: Number(event.target.value) })}
            className="accent-primary"
          />
        </label>
      ))}

      <div className="grid grid-cols-3 gap-3">
        {(Object.keys(CHOICES) as (keyof typeof CHOICES)[]).map((key) => (
          <label key={key} className="grid gap-1.5">
            <span className="font-medium">
              {{ font: "Font", size: "Text size", width: "Page width" }[key]}
            </span>
            <select
              className={field}
              value={theme[key]}
              onChange={(event) => set({ [key]: event.target.value })}
            >
              {Object.entries(CHOICES[key]).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={theme.highContrast}
          onChange={(event) => set({ highContrast: event.target.checked })}
          className="size-4 accent-primary"
        />
        High contrast (stronger borders and secondary text)
      </label>

      <div className="flex items-center gap-3 rounded-md border p-3">
        <Button size="sm">Sample button</Button>
        <a
          href="#appearance"
          className="font-medium whitespace-nowrap text-primary underline"
        >
          Sample link
        </a>
        <p role="status" className="ml-auto text-xs text-muted-foreground">
          Lowest accent contrast {weakest.toFixed(1)}:1 ·{" "}
          {weakest >= 4.5 ? "passes AA" : "below AA"}
        </p>
      </div>

      <div className="grid gap-1.5">
        <label htmlFor="theme-json" className="font-medium">
          Theme as JSON
        </label>
        <textarea
          id="theme-json"
          rows={4}
          spellCheck={false}
          className="rounded-md border border-input bg-transparent p-2 font-mono text-xs"
          value={json ?? JSON.stringify(theme, null, 2)}
          onChange={(event) => setJson(event.target.value)}
        />
        {invalid && (
          <p role="alert" className="text-xs text-danger">
            That is not valid JSON. Nothing was changed.
          </p>
        )}
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={json === null}
            onClick={importJson}
          >
            Apply JSON
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              saveTheme(DEFAULT_THEME);
              setJson(null);
            }}
          >
            Reset to default
          </Button>
        </div>
      </div>
    </div>
  );
}
