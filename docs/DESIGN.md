# Rugo Markets design system

Implemented in `app/src/styles/tokens.css` (tokens) and `app/src/styles/app.css` (components).

## Mission

Token-driven UI for a dashboard web app, optimized for consistency, accessibility and fast delivery.

- Audience: authenticated users and operators.
- Product surface: dashboard web app.
- Visual style: structured, tokenized, content-first.

## Exception: buttons

Buttons keep their own system and are exempt from the type, spacing and shadow tokens below:

- Font: Geist.
- Sizes: 14px text and 40px height (default); 13px and 32px (small); 16px and 48px (large).
- Padding: 16, 12 and 24px. Radius: 10, 8 and 12px.
- Variants: primary (brand gradient), secondary, ghost, yes, no, white.

The values live in the `--btn-*` tokens.

## Foundations

### Typography

- `font.family.primary` = Die Grotesk B. The stack is Die Grotesk B, ui-sans-serif, system-ui, -apple-system, sans-serif.
  - Die Grotesk B is a licensed typeface. If its webfont files are present, it is used. Otherwise the stack falls back to Inter Tight.
- `font.size.base` = 16px, `font.weight.base` = 400, `font.lineHeight.base` = 24px.
- Scale:

| Token | Size |
|---|---|
| xs | 12px |
| sm | 12.6px |
| md | 13px |
| lg | 13.4px |
| xl | 14px |
| 2xl | 14.8px |
| 3xl | 15px |
| 4xl | 15.8px |

Extensions:

- Display sizes for titles: 20px for sections, 28px for pages, and clamp(40px, 6vw, 64px) for the hero.
- A mono stack (Geist Mono) with tabular figures for every number.

### Color

| Token | Value |
|---|---|
| text.primary | #e6e6e8 |
| text.secondary | #c4c4c7 |
| text.tertiary | #8a8a8e |
| surface.base | #000000 |
| surface.raised | #060606 |
| surface.muted | #111112 |
| surface.strong | oklab(0.925504 0.000797033 -0.00255537 / 0.3) |
| border.default | #262629 |

Extensions:

- Status colors: YES #34d399, NO #fb7185, warning #fbbf24, info #7dd3fc, and their 10% surfaces.
- A brand accent, #8e9bff, used only for buttons, focus, and the fair-value chart line.

### Spacing

| Token | Value |
|---|---|
| space.1 | 2px |
| space.2 | 4px |
| space.3 | 6px |
| space.4 | 8px |
| space.5 | 10px |
| space.6 | 12px |
| space.7 | 14px |
| space.8 | 16px |

Layout gaps are multiples of `space.8`: 32px and 64px.

### Shadow and motion

- `shadow.1` is the card drop: `rgba(0,0,0,0.3) 0 20px 60px -20px`.
- `shadow.2` is the inset highlight.
- `shadow.3` is for upward sheets.
- `shadow.4` is none.
- Motion: instant 90ms, fast 150ms, normal 160ms, slow 240ms. All motion is 0ms under `prefers-reduced-motion`.

## Accessibility (WCAG 2.2 AA)

- Interaction must be keyboard-first.
- Every interactive element must show a visible focus ring: a 2px outline in `focus-ring`.
- Text must meet 4.5:1 contrast on base and muted surfaces. Large text must meet 3:1.
- Color must never be the only signal. YES/NO, health and alerts always carry a text label.
- Touch targets must be at least 24px. Buttons are 32 to 48px.

## Rules

Do:

- Use semantic tokens, not raw hex values.
- Every component must define default, hover, focus-visible, active, disabled, loading and error states.
- Specify responsive and edge-case handling: long names wrap with `overflow-wrap: anywhere`, tables scroll horizontally, and empty states give a next action.

Don't:

- Use low-contrast text or hidden focus indicators.
- Add one-off spacing or typography values.
- Use ambiguous labels. Write "Lock collateral and borrow", not "Submit".

## QA checklist

- [ ] No raw colors or sizes in components, except the `--btn-*` button system.
- [ ] Tab through every page: focus is always visible and the order is logical.
- [ ] Every action shows a loading state, and every failure shows a plain error.
- [ ] Every list and table has an empty state with a next action.
- [ ] At 375px wide there is no horizontal page scroll.
