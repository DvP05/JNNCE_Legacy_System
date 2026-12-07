// "The Legacy Ledger" colour tokens — the single source of truth for colour values.
// app/globals.css must declare the same values (tests/ui/scripts.test.ts and
// scripts/check-contrast.mjs both fail on drift). Values from /.ux-profile.md;
// dark chart hues, input borders and danger ink are derived so every pair passes AA.
// Plain object literal only: this file is also imported by Node (type stripping)
// from scripts/check-contrast.mjs, so keep it free of enums/namespaces.

export const tokens = {
  light: {
    paper: "#F8EFE6",
    card: "#FFFDF9",
    "paper-deep": "#F1E4D6",
    ink: "#1E1A17",
    "ink-muted": "#6A5F56",
    rule: "#E2D3C3",
    input: "#8C7B6D",
    path: "#E4572E",
    danger: "#B42318",
    "danger-ink": "#B42318",
    "on-danger": "#FFFFFF",
    "chart-1": "#E4572E",
    "chart-2": "#8A1C2B",
    "chart-3": "#2F7D79",
    "chart-4": "#6C4AB6",
    "chart-5": "#B7791F",
    "chart-6": "#6A5F56",
  },
  dark: {
    paper: "#14110F",
    card: "#1D1916",
    "paper-deep": "#1A1613",
    ink: "#F3EADF",
    "ink-muted": "#B3A698",
    rule: "#3A302A",
    input: "#7A6B5F",
    path: "#F07A55",
    danger: "#B42318",
    "danger-ink": "#F97066",
    "on-danger": "#FFFFFF",
    "chart-1": "#F07A55",
    "chart-2": "#E0707F",
    "chart-3": "#5FB3AD",
    "chart-4": "#A58BE8",
    "chart-5": "#D9A24A",
    "chart-6": "#B3A698",
  },
} as const;

export type Theme = keyof typeof tokens;
export type TokenName = keyof (typeof tokens)["light"];

/**
 * Every foreground/background pairing the UI uses, with its WCAG minimum:
 * 4.5 body text, 3 large text (≥24px, e.g. Path-orange display words) and
 * non-text UI (input borders, focus ring, chart marks).
 * Path orange is large-text-only and never sits on paper-deep (2.95:1 in light).
 */
export const contrastPairs: ReadonlyArray<{
  fg: TokenName;
  bg: TokenName;
  min: 4.5 | 3;
  use: string;
}> = [
  { fg: "ink", bg: "paper", min: 4.5, use: "body text" },
  { fg: "ink", bg: "card", min: 4.5, use: "card text" },
  { fg: "ink", bg: "paper-deep", min: 4.5, use: "section text" },
  { fg: "ink-muted", bg: "paper", min: 4.5, use: "secondary text, labels" },
  { fg: "ink-muted", bg: "card", min: 4.5, use: "card labels" },
  { fg: "ink-muted", bg: "paper-deep", min: 4.5, use: "section labels" },
  { fg: "paper", bg: "ink", min: 4.5, use: "primary button" },
  { fg: "danger-ink", bg: "paper", min: 4.5, use: "error text" },
  { fg: "danger-ink", bg: "card", min: 4.5, use: "error text in cards" },
  { fg: "on-danger", bg: "danger", min: 4.5, use: "danger button" },
  { fg: "path", bg: "paper", min: 3, use: "display words ≥24px" },
  { fg: "path", bg: "card", min: 3, use: "display words ≥24px on cards" },
  { fg: "input", bg: "paper", min: 3, use: "input border" },
  { fg: "input", bg: "card", min: 3, use: "input border on cards" },
  { fg: "input", bg: "paper-deep", min: 3, use: "input border in sections" },
  { fg: "ink", bg: "paper-deep", min: 3, use: "focus ring" },
  { fg: "chart-1", bg: "card", min: 3, use: "chart mark" },
  { fg: "chart-2", bg: "card", min: 3, use: "chart mark" },
  { fg: "chart-3", bg: "card", min: 3, use: "chart mark" },
  { fg: "chart-4", bg: "card", min: 3, use: "chart mark" },
  { fg: "chart-5", bg: "card", min: 3, use: "chart mark" },
  { fg: "chart-6", bg: "card", min: 3, use: "chart mark" },
  { fg: "chart-1", bg: "paper", min: 3, use: "chart mark on page" },
  { fg: "chart-2", bg: "paper", min: 3, use: "chart mark on page" },
  { fg: "chart-3", bg: "paper", min: 3, use: "chart mark on page" },
  { fg: "chart-4", bg: "paper", min: 3, use: "chart mark on page" },
  { fg: "chart-5", bg: "paper", min: 3, use: "chart mark on page" },
  { fg: "chart-6", bg: "paper", min: 3, use: "chart mark on page" },
];
