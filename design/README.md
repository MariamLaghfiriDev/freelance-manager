# Freelance Manager: design reference

These files are the source of the Claude Design canvas, exported so Claude Code can read them. Use them in Phase 4 of `ROADMAP.md`.

**How to read the screen files:** each file in `screens/` is a design mockup, not app code.
- The markup uses inline styles. Those give the exact colours, sizes, spacing and radii.
- `{{name}}` and `<sc-for list="{{rows}}">` are template placeholders. The sample data that fills them is in the `<script>` block at the bottom of each file.
- Copy the **look and layout** into the Next.js pages with Tailwind and the tokens below. Don't copy the template syntax, and don't change the pages' API calls or behaviour.

## Screen → page

| Design file | App page | Step |
|---|---|---|
| `Main.html` | `app/page.tsx` (landing) | 4.1 |
| `Dashboard.html` (top bar only) | app shell: replace the sidebar | 4.2 |
| `ProjectMobile.html` (bottom bar) | app shell on phones | 4.2 |
| `Dashboard.html` | `app/(dashboard)/dashboard/page.tsx` | 4.3 |
| `Clients.html` | `app/(dashboard)/clients/page.tsx` | 4.4 |
| `Projects.html` | `app/(dashboard)/projects/page.tsx` | 4.5 |
| `Project.html` + `ProjectMobile.html` | `app/(dashboard)/projects/[id]/page.tsx` | 4.6 |
| `InvoiceEditor.html` | new page `app/(dashboard)/invoices/new/page.tsx` (replaces the modal) | 4.7 |
| `Invoice.html` | `app/(dashboard)/invoices/[id]/page.tsx` + the list page | 4.8 |
| (style of `Clients.html` form) | `app/login`, `app/register` | 4.9 |

## Tokens (put in `app/globals.css` → `@theme`)

| Name | Hex | Use |
|---|---|---|
| `ink` | `#1B2550` | text, primary buttons, 2px top rules on lists |
| `ink-soft` | `#4A5478` | secondary text |
| `ledger` | `#E9EDF4` | page background |
| `paper` | `#FBFCFE` | panels, forms, top bar |
| `rule` | `#C9D3E6` | borders, row dividers |
| `paid` / `paid-soft` | `#0F6A49` / `#DCEFE6` | paid, done, completed |
| `due` / `due-soft` | `#9A4512` / `#F8E6D8` | overdue, errors, delete |
| `mark` | `#F3DC6B` | sent, in progress (yellow pill, text in `ink`) |

The green and orange are darker than in the earlier `fix/audit-and-landing` branch, so small text has enough contrast. Use these values.

## Type
- **Bricolage Grotesque** for headings and big numbers (700–800). **Instrument Sans** for everything else (400–600). Both are installed with `@fontsource-variable/*`.
- Money always uses `font-variant-numeric: tabular-nums` (the `.num` class).
- Sizes:

  | Element | Size |
  |---|---|
  | Page title | 36–40px |
  | Section title | 19–22px |
  | Body | 15–16px |
  | Small text | 13–14px |

## Components
- **Lists** are ledger rows: a 2px `ink` line on top, 1px `rule` lines between rows. Don't use grids of identical cards.
- **Panels:** `paper` background, 1px `rule` border, radius 14px, padding 22–26px.
- **Status pill:** fully rounded, 12px, weight 600. The colours come from the status mapping below.
- **Buttons:**

  | Kind | Style |
  |---|---|
  | Primary | `ink` background, `paper` text, radius 9px, height 44–48px |
  | Secondary | `paper` background, `rule` border |
  | Complete / paid actions | `paid` background |

- **Inputs:** height 46px, radius 9px, `rule` border, 2px `ink` border on focus. Every input has a real `<label>`.
- **Touch targets** are at least 44px. A visible focus ring on everything.

## Status mapping (whole app)

| Colour | Statuses |
|---|---|
| neutral: paper background, 1px rule border, ink-soft text | `draft`, `todo`, `pending`, `cancelled` |
| `mark` | `sent`, `in_progress` |
| `paid` | `paid`, `done`, `completed` |
| `due` | `overdue` |

## Copy
- Buttons say what they do: "Add client", "Create invoice", "Mark as paid", "Mark project as completed".
- The success message uses the same verb ("Client added", "Invoice marked as paid").
- Errors say what's wrong and how to fix it.
- Amounts show in MAD.
