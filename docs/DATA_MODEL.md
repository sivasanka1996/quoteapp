# Data model

Every Firestore collection, whole app, in one place. This supersedes any
per-feature schema notes elsewhere — if this file and a module doc disagree,
this file is correct (and the module doc needs fixing).

Project: `quoteapp-3f48e`. Rules today: `allow read, write: if true` for
every collection (test mode) — see [BUSINESS.md](BUSINESS.md) and the
handover checklist in `CLAUDE.md` for when this needs to change.

## Built today

### `customers/{id}`
```
name: string
phone: string
address: string
createdAt: timestamp          // written via serverTimestamp() — NOT a plain
                               // number despite the Customer type saying so;
                               // nothing reads/displays it today so this is
                               // latent, not yet a bug anyone's hit
```
Read/written by `src/shared/useCustomers.ts`. Shared by Quotations and
Billing — one customer directory for the whole business.

### `quotes/{id}`
```
customerId: string
customerName: string          // denormalized from customers/{id}.name
name: string                  // quote label, user-entered
lines: UILine[]                // see src/types.ts — qty/list/discount/final
                               // price/GST per line, all fields as strings
                               // (cost fields still in the shape, unused
                               // since Dec 2026 — see note below)
totalSale: number             // denormalized, for list display without
                               // recomputing from lines
status?: "draft" | "sent" | "accepted" | "declined"
                               // optional — quotes saved before this field
                               // existed read as undefined; use quoteStatus(q)
                               // from types.ts, which falls back to "draft"
gstEnabled?: boolean          // "Add GST / No GST" toggle — optional, quotes
                               // saved before it read as undefined; use
                               // gstEnabled(q) from types.ts (falls back to true)
createdAt: number             // Date.now(), not serverTimestamp()
updatedAt: number
```
Since the simplified item entry (Dec 2026) the editor only writes a line's
sell fields + `gstPct`; the cost fields (`costMode/costList/...`) stay in the
`UILine` shape and on old lines but nothing new fills them — see
[quotations.md](quotations.md).

Read/written by `src/shared/useQuotes.ts` (`useQuotes(customerId)` +
`useAllQuotes()` for the home/dashboard stat tiles).

### `ideas/{id}`
```
text: string
status: "idea" | "finalized" | "building" | "built"
service?: "dashboard" | "pricing" | "quotations" | "billing" | "general"
                               // optional — ideas saved before this field
                               // existed read as undefined; ideaService(idea)
                               // in types.ts falls back to "general"
createdAt: number             // Date.now(), not serverTimestamp()
updatedAt: number
```
Read/written by `src/ideas/useIdeas.ts`. No link to `customers`/`quotes` —
this is the dev-facing build tracker, not a business collection.

### `items/{id}` — Pricing catalog
```
name: string
brand: string                 // free text, e.g. "Finolex"; "" when no brand split
unit: string                  // e.g. "per piece", "per meter" — optional
costMode: "discount" | "direct"
costList, costDisc1, costDisc2, costRate: string   // same shape as UILine's cost fields
updatedAt: number
source: "manual" | "image"    // how the item was entered
```
Cost only — no sell fields. One row per item **per brand** (same item in two
brands = two rows); no quantity-based price tiers. Sell price to the
customer stays entirely in the quote tool (`QuoteEditor.tsx`'s existing
discount chains), not in this collection. Read/written by
`src/pricing/usePricing.ts`.

### `invoices/{id}` — Billing (Step 6)
```
customerId: string
customerName: string          // denormalized from customers/{id}.name
name: string                  // invoice label, user-entered — mirrors quotes.name
invoiceNumber: string         // "INV-YYYYMMDD-NN" — placeholder scheme,
                               // NN = invoices already created today, read
                               // fresh at save time; see billing.md
quoteId?: string               // set when converted from an accepted quote;
                               // otherwise absent (standalone invoice)
lines: UILine[]                // identical shape to quotes.lines
totalSale: number              // denormalized, for list display
paymentStatus: "unpaid" | "partial" | "paid"
gstEnabled?: boolean          // same as quotes.gstEnabled — missing = on;
                               // copied from the quote on Convert to Invoice
createdAt: number              // Date.now(), not serverTimestamp()
updatedAt: number
```
Read/written by `src/shared/useInvoices.ts` (`useInvoices(customerId)` +
`useAllInvoices()` for the Billing home screen and the Dashboard's
"Unpaid Invoices" stat). No structural link back to the quote it was
converted from beyond the stored `quoteId` — the quote itself is never
mutated by a conversion.

### `feedback/{id}` — AI Feedback Bot
```
text: string
status: "pending" | "in_progress" | "applied" | "failed"
page: string                  // pathname the feedback was submitted from
createdAt: number             // Date.now()
updatedAt: number
result?: string               // short summary the agent writes back
commitSha?: string            // set when status is "applied"
```
Read/written by `src/shared/useFeedback.ts` from the browser (add only), and
by `scripts/ai-feedback/*.mjs` + the AI feedback agent itself from
`.github/workflows/ai-feedback.yml` (claim/finalize). See
[feedbackbot.md](feedbackbot.md).

## Shared types

`UILine` (the per-line shape used by both `quotes.lines` and
`invoices.lines`) lives in `src/types.ts`. Every numeric field is a `string`
— empty stays empty instead of becoming `"0"`; the calc engine
(`src/calc/engine.ts`) does the `parseFloat(...) || 0` at its boundary, not
the UI.
