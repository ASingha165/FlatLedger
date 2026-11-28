---
name: "FlatLedger"
description: "A high-contrast, ultra-clear light-mode design system for residential flat maintenance and expenditure management, built for older adults and non-technical users."
---

## Overview

FlatLedger is designed to feel like a calm, trustworthy neighborhood passbook brought to the screen. Its primary users are older adults and residents who may be unfamiliar with complex software, alongside volunteer building administrators who need reliable, error-free record keeping. Every visual decision prioritizes immediate legibility, generous touch targets, and unambiguous hierarchy over visual flair.

The aesthetic is **Minimalist Banking**: crisp white surfaces (`#FFFFFF`), subtle cool-blue accents (`#00288E` / `#1E40AF`), high-contrast slate ink (`#1A1B22`), and clear semantic status indicators (green for Paid, amber for Partial, red for Unpaid). There are no decorative gradients, no complex charts, and no unnecessary animations.

## Colors

The palette pairs a pure white primary canvas with deep, authoritative banking blues for primary actions and active navigation, and high-contrast neutrals for text and table structure. Semantic status colors are reserved strictly for payment statuses (`Paid`, `Partial`, `Unpaid`) and system feedback banners.

- **Primary (`#00288E`):** Used for primary action buttons, active navigation states, and key interactive controls.
- **Primary Container (`#1E40AF` / `#DDE1FF`):** Used for subtle active highlights and selected month/year pills.
- **Surface (`#FFFFFF` & `#F4F2FC`):** Pure white page background with soft off-white containers for summary cards and table headers.
- **Status Colors:** Green (`success`) for Paid, Amber (`warning`) for Partial, and Red (`error`) for Unpaid or destructive confirmations.

```yaml
colors:
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  primary-95: "#EFEFFF"
  primary-90: "#DDE1FF"
  light:
    primary: "#00288E"
    on-primary: "#FFFFFF"
    primary-container: "#1E40AF"
    on-primary-container: "#FFFFFF"
    secondary: "#525C87"
    on-secondary: "#FFFFFF"
    secondary-container: "#DDE1FF"
    on-secondary-container: "#0E1840"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FFFFFF"
    on-background: "#1A1B22"
    surface: "#FFFFFF"
    surface-dim: "#DAD9E3"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F4F2FC"
    surface-container: "#EEEDF7"
    surface-container-high: "#E8E7F1"
    surface-container-highest: "#E3E1EB"
    on-surface: "#1A1B22"
    surface-variant: "#E1E1F2"
    on-surface-variant: "#444653"
    outline: "#5C5E6B"
    outline-variant: "#C4C5D5"
    inverse-surface: "#2F3037"
    inverse-on-surface: "#F1F0FA"
    inverse-primary: "#B8C4FF"
  dark:
    primary: "#B8C4FF"
    on-primary: "#002584"
    primary-container: "#1E40AF"
    on-primary-container: "#FFFFFF"
    secondary: "#BBC4F6"
    on-secondary: "#242E56"
    secondary-container: "#3B446E"
    on-secondary-container: "#DDE1FF"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#12131A"
    on-background: "#E3E1EB"
    surface: "#12131A"
    surface-dim: "#12131A"
    surface-bright: "#383940"
    surface-container-lowest: "#0D0E14"
    surface-container-low: "#1A1B22"
    surface-container: "#1E1F26"
    surface-container-high: "#282A31"
    surface-container-highest: "#33343C"
    on-surface: "#E3E1EB"
    surface-variant: "#444653"
    on-surface-variant: "#C4C5D5"
    outline: "#8E909F"
    outline-variant: "#444653"
    inverse-surface: "#E3E1EB"
    inverse-on-surface: "#2F3037"
    inverse-primary: "#3755C3"
```

## Typography

Typography is intentionally oversized and generous to support older adults and effortless scanning. **Alata** provides clean, geometric clarity for page titles and metric figures. **Lato** handles all body copy, form labels, table cells, and button text with open counters and high legibility. **Spline Sans Mono** is reserved for tabular numbers, flat codes, and currency figures when monospace alignment aids scanning.

Minimum body size is `16px` (`body-md`), with primary reading text at `18px` (`body-lg`). All numeric figures use `tabular-nums` so columns of currency amounts align vertically.

```yaml
typography:
  display-lg:
    fontFamily: "Alata"
    fontSize: 40px
    fontWeight: 400
    lineHeight: 48px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Alata"
    fontSize: 30px
    fontWeight: 400
    lineHeight: 38px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Alata"
    fontSize: 32px
    fontWeight: 400
    lineHeight: 40px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Alata"
    fontSize: 26px
    fontWeight: 400
    lineHeight: 34px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Lato"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: 0px
  title-md:
    fontFamily: "Lato"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 26px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Lato"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0px
  body-md:
    fontFamily: "Lato"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Lato"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 22px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Lato"
    fontSize: 14px
    fontWeight: 700
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Lato"
    fontSize: 13px
    fontWeight: 700
    lineHeight: 18px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 16px
    fontWeight: 500
    lineHeight: 24px
    letterSpacing: 0px
```

## Layout & Spacing

FlatLedger uses a **Mobile-First Fluid Grid** that scales up to a **Fixed-Max-Width Container** (`1200px`) on laptops and desktops. A strict `8px` base unit governs all spacing, with generous touch targets (minimum `48px` height on all buttons, tabs, and inputs) so users with reduced dexterity can tap accurately.

- **Mobile (`< 768px`):** Single-column stacked layout with `16px` horizontal page padding and a persistent, labeled bottom navigation bar or large top segmented tabs.
- **Tablet & Desktop (`>= 768px`):** Persistent top navigation bar with clear text labels and icons, 2-column or 4-column summary card grid, and full-width horizontally scrollable Excel-style tables with sticky first columns.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 24px
```

## Elevation & Depth

FlatLedger relies on **Crisp Structural Borders** rather than heavy drop shadows. Cards, tables, and form panels sit on pure white (`#FFFFFF`) or subtle cool-tint (`#F4F2FC`) surfaces, separated by `1px` `outline-variant` (`#C4C5D5`) borders. Interactive focus states use a clear `2px` primary blue ring so keyboard and touch users always know where they are.

## Shapes

Corners are gently rounded (`8px` default for buttons and inputs, `12px` for cards and tables) to feel approachable and modern without sacrificing the crisp, ledger-like alignment of an Excel-style table. Status badges use `full` pill rounding (`9999px`) so they are immediately distinguishable from rectangular buttons.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

FlatLedger intentionally avoids unnecessary animations. State transitions (hover, focus, button press) are instantaneous (`100ms` color/opacity only) so the interface feels calm, predictable, and never disorienting for older adults. Nothing bounces, slides unnecessarily, or loops.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
```

## Voice & Content Strategy

- **Tone:** Plain, respectful, and crystal clear. Avoid accounting jargon ("accrual", "amortization", "receivables", "disbursements"); use everyday words ("Total Maintenance Collected", "Total Expenses", "Available Balance", "Unpaid").
- **Capitalisation:** Title Case for section headings and primary action buttons (`Add Flat`, `Record Payment`, `Download PDF`); Sentence case for helper text and empty-state instructions.
- **Empty States:** Never show fake numbers or sample residents. When a table or list has no entries yet, explain clearly in one short sentence what the administrator can do to add the first record, and show a clear action button (when in Administrator mode) or a calm read-only notice (when in Resident mode).
- **View vs. Edit Distinction:** Clearly indicate whether the user is viewing in **Resident (Read-Only)** mode or **Administrator** mode. Destructive actions (such as removing a flat or deleting a column) always require an explicit confirmation step with plain-language consequences.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
