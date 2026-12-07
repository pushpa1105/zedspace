# Design system

A lavender canvas, white sheets and cards, and one violet accent (the look of the
zed-dashboard starter's "lavender" preset and "inset" layout). All of it is defined in
[`src/app/globals.css`](../src/app/globals.css); components never use raw colours.

## Three layers

1. **Dials** — what a theme changes: `--accent-h`, `--accent-c`, `--neutral-h`, `--neutral-c`,
   `--radius`, `--doc-width`.
2. **Semantic tokens** — what components use, derived from the dials once per mode.
3. **Tailwind aliases** — the tokens exposed as utilities.

## Colour tokens

| Token                                | Utility                                                            | Use                                                              |
| ------------------------------------ | ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `--surface`                          | `bg-surface` / `bg-background`                                     | the document sheet                                               |
| `--surface-sunken`                   | `bg-surface-sunken`                                                | the app canvas (sidebar, page behind the sheet and cards)        |
| `--surface-raised`                   | `bg-surface-raised` / `bg-card`                                    | menus, dialogs, cards                                            |
| `--hover`                            | `bg-hover`                                                         | hovered row or ghost button                                      |
| `--selected`, `--selected-text`      | `bg-selected`, `text-selected-foreground`                          | tinted icon tiles, avatars, the current sidebar entry's text     |
| (gradient)                           | `bg-brand`                                                         | logo, sign-in panel, home banner: the accent sliding 22° in hue  |
| `--text`                             | `text-foreground`                                                  | default text                                                     |
| `--text-muted`                       | `text-muted-foreground`                                            | secondary text, icons                                            |
| `--border`, `--border-strong`        | `border-border`, `border-border-strong` / `border-input`           | dividers; form fields                                            |
| `--accent`, `--accent-text`          | `bg-primary`, `text-primary-foreground`                            | primary actions                                                  |
| `--focus`                            | `ring-ring`                                                        | focus outline (one global `:focus-visible` rule)                 |
| `--danger`, `--success`, `--warning` | `text-danger` / `text-destructive`, `text-success`, `text-warning` | status — always paired with words or an icon, never colour alone |

## Scales

| Scale          | Values                                                                                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Spacing        | 4px base (Tailwind: `p-1` = 4px, `gap-2` = 8px …)                                                                                              |
| Type           | 12 `text-xs` (meta) · 14 `text-sm` (UI) · 16 `text-base` (document) · 18 `text-lg` (dialog titles) · 20 `text-xl` · 36 `text-4xl` (page title) |
| Control height | `--control-sm` 28px (dense data) · `--control-md` 32px · `--control-lg` 40px (touch, primary forms)                                            |
| Radius         | `--radius` 10px; `rounded-sm/md/lg/xl` derive from it                                                                                          |
| Elevation      | `shadow-raised` (cards) · `shadow-overlay` (dialogs, drawers)                                                                                  |
| Motion         | `--motion-fast` 120ms · `--motion-base` 200ms; disabled under `prefers-reduced-motion`                                                         |
| Layers         | `--layer-sticky` 10 · `--layer-drawer` 30 · `--layer-overlay` 40 · `--layer-toast` 50                                                          |
| Reading width  | `--doc-width` 46rem                                                                                                                            |

## Modes

`light` and `dark` are implemented, chosen by the user or the system; the choice is applied
before first paint (no flash) and persists. The editor follows through its `data-theme`
attribute and reads our tokens via `--z-*` variables, so the document, menus and comments
share one palette.

## Layout

- Desktop: resizable sidebar (200–480px, drag or arrow keys, remembered) on the canvas; the
  content is a rounded sheet beside it (`workspace-shell.tsx`); the document sits at reading
  width inside the sheet · comments panel on demand. The current sidebar entry is a raised
  white pill.
- Outside a workspace (sign in, onboarding, invitations): `AuthShell` in
  `components/layout/brand.tsx`, a card beside a brand panel on wide screens.
- Phone: sidebar becomes a drawer that closes on navigation; row actions are always visible
  (no hover); the comments panel overlays.

## Accessibility baseline

Real buttons/links/inputs with labels; sidebar is a `tree`; dialogs are native `<dialog>`;
status text uses `role="status"` / `role="alert"`; one visible focus style.
Not yet audited: screen-reader pass of the editor, 200% zoom, contrast measurements.

## Planned (matrix row TH-1) — not built

Theme editor with live preview, high-contrast mode, accent/neutral/font/density/radius/width
controls, workspace branding, validated JSON import/export, contrast checks, and the
precedence order: product defaults → workspace theme → personal preference → published-site
theme. The dials above are the hooks it will write to.

## Theme editor

`lib/theme.ts` defines the `Theme` a person may edit (accent hue and strength, neutral hue,
radius, font, text size, page width, high contrast), `parseTheme` (repairs any input, used for
storage and JSON import) and `themeVars` (theme → the dial variables above).
`hooks/use-appearance.ts` keeps it in `localStorage` and writes the variables onto `<html>`;
`components/layout/appearance.tsx` is the dialog.

Lightness is deliberately not editable. Because every semantic colour fixes its own lightness,
any hue and strength the sliders allow keeps WCAG AA contrast; `theme.test.ts` checks the whole
range and the dialog shows the lowest ratio for the current choice. "Text size" scales the root
font size, so everything sized in rem follows. High contrast is the `.high-contrast` class.
