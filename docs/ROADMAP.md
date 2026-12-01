# Roadmap

## Vision

One app, four business-facing areas for Dad's electrical supply business,
plus one dev-facing tool:

- **Dashboard** — overview: stat tiles, tiles into the other sections.
- **Pricing** — a persistent vendor **cost** catalog, by item and brand, fed
  by photographing vendor price lists (reuses the existing image-reading
  pipeline). Sell pricing stays in Quotations' item form.
- **Quotations** — today's existing feature, extended to pull prices from the
  Pricing catalog instead of typing them from scratch each time. Since Dec
  2026 the item form is simplified to (optional) list price + discount or final price
  (sell only, no cost/profit) with a per-quote Add GST / No GST switch — see
  [quotations.md](quotations.md).
- **Billing** — invoice generation, either standalone or converted from an
  accepted quote.
- **Idea Tracker** (dev-facing, not a "business" area) — tracks the build-out
  of this project itself: raw ideas, finalized decisions, what's being built,
  what's shipped.

## Architecture stance

Single Firebase Spark-plan React app. Modules are **code-level** boundaries
(separate files/components/hooks), not separate services, deployments, or a
multi-tenant data model. This is deliberate: the app serves one business
today, and splitting infrastructure now would be pure overhead. If the
business ever needs to scale to multiple tenants, the modular code makes
that a refactor, not a rewrite.

No router library — `AppRouter.tsx` parses `window.location.pathname` into a
`Route` union on load and on every `popstate`, and a `navigate()` helper
pushes new paths via the plain History API. Real URLs per screen (`/`,
`/ideas`, `/pricing`, `/quotation`, `/quotation/customer/:id`,
`/quotation/customer/:id/quote/:id`, `/billing`,
`/billing/customer/:id`, `/billing/customer/:id/invoice/:id`) —
back/forward and refresh-to-same-screen work without a router dependency.
Firebase Hosting already rewrites every path to `index.html`
(`firebase.json`), so this needed no hosting config change.

`src/` is organized by module, one folder each:
`src/dashboard/`, `src/quotations/`, `src/ideas/`, `src/pricing/`,
`src/billing/`, plus `src/shared/` for code used by more than one module
(`AppHeader`, `StatusBadge`, `CompanySettings`, `ImageReader`,
`VoiceReader`, `useCustomers`, `useQuotes`, `useInvoices`,
`useCompanySettings`, `priceMode`, `matchCatalog`, `lineHelpers`,
`LineItemsEditor`). App-wide infrastructure (`AppRouter.tsx`, `types.ts`,
`firebase.ts`, `format.ts`, `calc/`) stays at `src/` root. Note
`src/quotations/QuoteEditor.tsx` and `src/billing/InvoiceEditor.tsx` both
import `usePricing` from `src/pricing/` — a deliberate cross-module
dependency, since both consuming the Pricing catalog is the point of
Step 4.

## Current phase

**All six build-order steps are done.** Dashboard, Pricing, Quotations
(with catalog autocomplete), and Billing are all built and wired together;
the Idea Tracker has tracked the whole build. On top of that, an **AI
Feedback Bot** has been added (outside the original five-area plan): a
floating in-app button writes feedback to Firestore, and a GitHub Actions
workflow runs Claude Code to fix it and push straight to `main`,
fully automatically — see [feedbackbot.md](feedbackbot.md). What's next is
Dad actually using it and the pre-handover checklist in `CLAUDE.md` (auth,
locking Firestore rules, etc.) — not a new module.

**Dec 2026:** simplified the quote/invoice item form at Siva's request
(list price + discount *or* final price, no cost side, no profit display,
per-quote GST on/off) — see [quotations.md](quotations.md).

## Build order

| Step | What | Status |
|---|---|---|
| 0 | Scaffold `docs/` (this folder) | Done |
| 1 | Idea Tracker (`useIdeas.ts`, `IdeaTracker.tsx`) | Done |
| 2 | Dashboard shell + `Section` routing in `AppRouter.tsx` | Done |
| 3 | Pricing (`usePricing.ts`, `PricingScreen.tsx`, reuses `ImageReaderPanel`) — cost-only catalog, by item+brand, no sell/no qty tiers | Done |
| 4 | Quotations ↔ Pricing autocomplete in `QuoteEditor.tsx` — manual-typing dropdown + image/voice auto-fill via `matchCatalog.ts` | Done |
| 5 | Extract shared line-items editor out of `QuoteEditor.tsx` — `LineItemsEditor.tsx` + `lineHelpers.ts`, no behavior change | Done |
| 6 | Billing (`useInvoices.ts`, `InvoiceEditor.tsx`, `BillingHomeScreen.tsx`, `BillingCustomerScreen.tsx`, Convert-to-Invoice) | Done |

Each step ships and is checked (`npm run lint`, `npm run build` i.e.
`tsc -b`, manual pass) before the next starts. `npm test` is run too, but
every test file currently fails with the same pre-existing
vitest/environment error (`Cannot read properties of undefined (reading
'config')`) — reproduced on unmodified, already-committed code via
`git stash`, so it's unrelated to any of these six steps and still unfixed.
Each step's doc update happens in the same commit as its code — this
table's Status column and each module doc are kept current as part of the
work, not batched later.

## Docs index

- [DATA_MODEL.md](DATA_MODEL.md) — every Firestore collection and field, whole app
- [CONFIG.md](CONFIG.md) — where every API key / env var / secret lives
- [BUSINESS.md](BUSINESS.md) — Dad's business domain, profit model, GST handling
- [DEPLOY.md](DEPLOY.md) — release, APK build, key rotation, rollback steps
- [dashboard.md](dashboard.md)
- [pricing.md](pricing.md)
- [quotations.md](quotations.md)
- [billing.md](billing.md)
- [ideas.md](ideas.md)
- [feedbackbot.md](feedbackbot.md)
