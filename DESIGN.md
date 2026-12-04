# Parcours — Style Reference

FläktGroup IAM workspace, based on `docs/interface.md`, `docs/API.md` and the accessibility brief. Prioritize each actor's pending decisions, responsible teams and next steps. The supplied monochrome logo informs graphite accents and warm neutral surfaces. This guide governs `frontend/`.

## Tokens — Colors

Defined once in `frontend/src/theme.css`, exposed as semantic Tailwind utilities.

| Token | Value | Role |
| --- | --- | --- |
| background | #f5f6f4 | Canvas |
| surface | #ffffff | Panels and controls |
| ink | #202321 | Main text |
| muted | #535b55 | Supporting text |
| border | #cdd2cd | Decorative dividers |
| control | #758078 | Input/button boundaries |
| accent | #292e29 | Primary action, selected navigation |
| accent-hover | #111511 | Primary hover |
| accent-soft | #e8ece6 | Selected surface |
| nav / nav-text | #202321 / #f5f6f4 | Backdrop and reserved inverse text |
| danger / danger-soft | #9c2635 / #fff0f0 | Error |
| warning / warning-soft | #744500 / #fff4d9 | Hold or offline |
| success / success-soft | #215436 / #e5f2e9 | Active or saved |
| info / info-soft | #244b5b / #eaf3f7 | Informational status |
| focus | #a13600 | Keyboard outline |

High-contrast overrides: ink #101510, muted #263026, border #657365, control #475647, accent #111811, background #ffffff. Text target >=4.5:1; control boundaries >=3:1. Divider colors are decorative, not control boundaries. Always pair status color with text and an icon.

## Tokens — Typography

Segoe UI, Arial, sans-serif; no remote fonts. Size/line-height: xs 12/16, sm 14/20, base 16/24, lg 18/28, xl 20/28, 2xl 24/32, 3xl 30/36, 4xl 36/40 (desktop login only). Body 400, labels 500, headings 600, key numbers 700. Tabular numerals for counts. One h1 per page. Root scales 100/115/125%; reading spacing .04em letter, .12em word, 1.8 line-height.

## Tokens — Spacing & Shapes

Use the 4px rhythm: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64px. Interactive targets >=44px. Radius sm 4px (badges), md 8px (controls), lg 12px (panels). Borders 1px. Separate surfaces with borders, not heavy shadows. Focus 2px outline with 3px offset. Transition 150ms; respect reduced motion.

## Components

- Buttons: graphite primary, bordered secondary, quiet navigation. Hover surface change, visible focus, disabled controls and mutation lock prevent repeated submissions.
- Inputs: persistent labels, inline validation and described errors. Preserve entered values when requests fail. Country suggests editable timezone/language; never silently change the time entered in the browser's timezone.
- KPI grid: counts derive from authorized API records. Pending decisions appear in the action queue.
- Directory: sortable semantic table with sticky headers on desktop; structured cards and full-width open buttons on mobile. No mobile horizontal scrolling.
- Login: pair a locally bundled, full-bleed air-handling-unit photo with a white sign-in panel; use a 4:3 photo on smaller screens and do not put text over the image. Beneath the introduction, show the three real lifecycle stages as a compact, accessible process line.
- Overlays: native modal, focus trap, Escape dismissal, return to opener. Full-screen mobile sheets with sticky heading/action bar. Stepper vertical on mobile, horizontal from 768px.
- States: skeleton, first-use empty, search no-results/reset, request failure/retry, offline with retained data, denied permission, session reauthentication, busy, validation and saved announcements. No production mock toggle.
- Brand: `/images/flaktgroup-logo.webp` from `frontend/public/images/` and `backend/static/images/`. Preserve intrinsic 472:236 ratio using object-contain and a white backing. Alt: `FläktGroup`. Use in top bar, mobile menu, activation summary and favicon. Never recolor or distort it.

## Layout

Sidebar 224px from 1024px; menu drawer below. Main max 1280px. Page padding 16px mobile / 32px from 768px. KPI grid 1 column below 640px, 2 below 1024px, 4 above. Dialog max 576px; drawer 896px. Regular dialogs use 90dvh and a 16px outer margin; dialogs fill the screen below 640px. Filters and role controls wrap.

## Do's and Don'ts

Use semantic theme utilities; no hex values in TSX. Use lucide icons with accessible labels. All records, managers, checklist progress, notifications and role choices come from the API. Demo data is seeded in SQLite only when enabled and clearly labeled. No decorative gradients, glass, ornamental cards or heavy shadows. All UI copy uses FR/EN locale strings; dates show the actor's explicit timezone.

## Agent Prompt Guide

Read this guide before editing the UI. Reuse shared controls and tokens. Preserve server permissions, transaction boundaries, keyboard behavior and recovery actions. Test actual rendered states at desktop and mobile widths.

## Open questions

Mailbox/account operations persist locally; no external directory or email provider is configured. Real screen-reader and browser-zoom audits are still needed before claiming full WCAG conformance.
