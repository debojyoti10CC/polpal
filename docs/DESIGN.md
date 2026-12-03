# Kimia — UI design guidance (applied to the PolyLend / Market Agent web app)

Source: design spec supplied by the team. The web app (market list, market detail, borrow/repay, liquidation feed, agent feed) must follow these tokens and rules.

## Mission
Create implementation-ready, token-driven UI guidance for Kimia that is optimized for consistency, accessibility, and fast delivery across documentation site.

## Brand
- Product/brand: Kimia
- URL: https://beta.kimia.live/
- Audience: developers and technical teams
- Product surface: documentation site

## Style Foundations
- Visual style: structured, tokenized, content-first
- Main font style: `font.family.primary=Poppins`, `font.family.stack=Poppins, Poppins Fallback, ui-sans-serif, system-ui, sans-serif`, `font.size.base=16px`, `font.weight.base=400`, `font.lineHeight.base=24px`
- Typography scale: `font.size.xs=11px`, `font.size.sm=12px`, `font.size.md=13px`, `font.size.lg=14px`, `font.size.xl=15px`, `font.size.2xl=16px`, `font.size.3xl=20px`
- Color palette: `color.text.primary=#f4f4f5`, `color.text.secondary=#8b8b93`, `color.text.tertiary=oklab(0.967428 0.000417888 -0.00125271 / 0.8)`, `color.text.inverse=oklab(0.967428 0.000417888 -0.00125271 / 0.9)`, `color.surface.base=#000000`, `color.surface.muted=#101013`, `color.surface.raised=#1f1f24`, `color.surface.strong=oklab(0.241417 0.00256452 -0.00909808 / 0.6)`, `color.border.strong=#2a2a30`
- Spacing scale: `space.1=6px`, `space.2=8px`, `space.3=10px`, `space.4=12px`, `space.5=16px`, `space.6=20px`, `space.7=24px`, `space.8=32px`
- Radius/shadow/motion tokens: `radius.xs=8px`, `radius.sm=12px`, `radius.md=26843500px` | `shadow.1=rgba(0, 0, 0, 0.55) 0px 2px 4px 0px inset, rgba(255, 255, 255, 0.08) 0px -1px 0px 0px inset, rgba(255, 255, 255, 0.06) 0px 1px 0px 0px`, `shadow.2=rgba(255, 255, 255, 0.45) 0px 1px 0px 0px inset, rgba(0, 0, 0, 0.22) 0px -2px 4px 0px inset, rgba(0, 0, 0, 0.45) 0px 3px 0px 0px, rgba(0, 0, 0, 0.4) 0px 6px 12px 0px` | `motion.duration.instant=120ms`, `motion.duration.fast=150ms`

## Accessibility
- Target: WCAG 2.2 AA
- Keyboard-first interactions required.
- Focus-visible rules required.
- Contrast constraints required.

## Writing Tone
Concise, confident, implementation-focused.

## Rules: Do
- Use semantic tokens, not raw hex values, in component guidance.
- Every component must define states for default, hover, focus-visible, active, disabled, loading, and error.
- Component behavior should specify responsive and edge-case handling.
- Interactive components must document keyboard, pointer, and touch behavior.
- Accessibility acceptance criteria must be testable in implementation.

## Rules: Don't
- Do not allow low-contrast text or hidden focus indicators.
- Do not introduce one-off spacing or typography exceptions.
- Do not use ambiguous labels or non-descriptive actions.
- Do not ship component guidance without explicit state rules.

## Guideline Authoring Workflow
1. Restate design intent in one sentence.
2. Define foundations and semantic tokens.
3. Define component anatomy, variants, interactions, and state behavior.
4. Add accessibility acceptance criteria with pass/fail checks.
5. Add anti-patterns, migration notes, and edge-case handling.
6. End with a QA checklist.

## Required Output Structure
- Context and goals.
- Design tokens and foundations.
- Component-level rules (anatomy, variants, states, responsive behavior).
- Accessibility requirements and testable acceptance criteria.
- Content and tone standards with examples.
- Anti-patterns and prohibited implementations.
- QA checklist.

## Component Rule Expectations
- Include keyboard, pointer, and touch behavior.
- Include spacing and typography token requirements.
- Include long-content, overflow, and empty-state handling.
- Include known page component density: buttons (23), links (13), navigation (4), inputs (2), cards (1).

- Extraction diagnostics: Audience and product surface inference confidence is low; verify generated brand context.

## Quality Gates
- Every non-negotiable rule must use "must".
- Every recommendation should use "should".
- Every accessibility rule must be testable in implementation.
- Teams should prefer system consistency over local visual exceptions.
