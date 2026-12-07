# Quotations

## Status
Built — this is the original app, live in production.

## What it does
Lets Dad build a quote for a customer: add line items by hand, by photo
(image reading), or by voice; price each line with just a **final price**, or an optional **list price**
plus **either a discount % or a final price** (he types one, the other
fills in); choose **Add GST / No GST** for the whole quote; see live totals
(subtotal, GST, grand total) as he edits; mark the quote's status (draft / sent /
accepted / declined); and switch to a customer-facing view that hides
cost/profit, for printing or sharing as a PDF over WhatsApp. Line items can
also be matched against the Pricing catalog to pull in the list price
automatically (Step 4) — see "Decisions made" below. An accepted quote can be converted
into a Billing invoice with one tap (Step 6) — see
[billing.md](billing.md).

## Key files
- `src/quotations/HomeScreen.tsx` — customer search/add/list (entry point)
- `src/quotations/CustomerScreen.tsx` — a customer's quote history, status
  filter, and the `→ Invoice` convert button on accepted quotes
- `src/quotations/QuoteEditor.tsx` — the editor screen shell: top bar, items
  list, blanket discount panel, status picker, summary/profit cards, save.
  **As of Step 5 this is much thinner than it used to be** — the actual
  line-row/line-editor/price-input components and their pure helpers moved
  out; see "Step 5: what moved where" below.
- `src/quotations/CustomerView.tsx` — the customer-facing document
  (print/share); gained `documentTitle`/`invoiceNumber` props in Step 6 so
  Billing's `InvoiceEditor` can reuse it unchanged for the invoice view
- `src/calc/engine.ts` — pure pricing/profit/GST math, no UI, no network
- `src/shared/useQuotes.ts` — Firestore CRUD, `useQuotes(customerId)` +
  `useAllQuotes()` for aggregate stats
- `src/shared/StatusBadge.tsx` — status pill + picker (quote status); gained
  `PaymentStatusBadge`/`PaymentStatusPicker` alongside it in Step 6, for
  Billing's payment status — same file, same pattern, this code untouched
- `src/shared/matchCatalog.ts` — `findMatches()` (name-contains, for the
  autocomplete dropdown) and `exactMatch()` (name-exact, for image/voice
  auto-fill), both against `usePricing()`'s items
- `src/shared/LineItemsEditor.tsx` *(new in Step 5)* — `LineRow`,
  `LineEditorSheet`, `PriceSide`/`SidePatch`, `Row`, and the Pencil/Trash/
  Plus/Camera/Mic icon components — extracted out of `QuoteEditor.tsx` so
  Billing's `InvoiceEditor.tsx` can use the identical line-editing UI
  without duplicating it. Still renders with `QuoteEditor.css`'s `qe-*`
  classes (unmoved — that CSS is already bundled globally since
  `QuoteEditor.tsx` is unconditionally imported by `AppRouter.tsx`).
- `src/shared/lineHelpers.ts` *(new in Step 5)* — `blankLine`, `toLineInput`,
  `catalogMatchFor`, `discountLabel`, `applyBlanket`, and (since the
  simplified item entry) `listPatchFrom`, `discountFieldValue`,
  `finalPriceFieldValue`, `discountPatch`, `finalPricePatch`,
  `finalPriceOf` — the pure (non-component) helpers that used to
  live inside `QuoteEditor.tsx`. Split into a separate file from
  `LineItemsEditor.tsx` because `react-refresh/only-export-components`
  forbids exporting plain functions alongside components from the same
  file — same reason `priceMode.ts` exists.
- `src/sharePdf.ts`, `src/shared/ImageReader.tsx`, `src/shared/VoiceReader.tsx`
  — shared utilities also used elsewhere
- `src/AppRouter.tsx` — resolves `/quotation`, `/quotation/customer/:id`, and
  `/quotation/customer/:id/quote/:id` into this flow's screens; see
  [dashboard.md](dashboard.md)'s Key files for the routing mechanism

## Step 5: what moved where
A pure refactor, no behavior change — done so Billing's `InvoiceEditor`
could reuse the line-items UI instead of forking ~400 lines of it. Before
this, everything below lived as local functions inside
`src/quotations/QuoteEditor.tsx`:

| Symbol | Moved to | Kind |
|---|---|---|
| `blankLine` | `src/shared/lineHelpers.ts` | function |
| `toLineInput` | `src/shared/lineHelpers.ts` | function |
| `costPatchFrom` | `src/shared/lineHelpers.ts` | function |
| `catalogMatchFor` | `src/shared/lineHelpers.ts` | function |
| `discountLabel` | `src/shared/lineHelpers.ts` | function |
| `applyBlanket` + `Blanket`/`BlanketSide` | `src/shared/lineHelpers.ts` | function + types |
| `LineRow` | `src/shared/LineItemsEditor.tsx` | component |
| `LineEditorSheet` | `src/shared/LineItemsEditor.tsx` | component |
| `PriceSide` + `SidePatch` | `src/shared/LineItemsEditor.tsx` | component + type (already exported pre-Step-5 for Pricing's edit sheet; now lives in the new file instead of `QuoteEditor.tsx`) |
| `Row` (summary dt/dd row) | `src/shared/LineItemsEditor.tsx` | component |
| `PencilIcon`/`TrashIcon`/`PlusIcon`/`CameraIcon`/`MicIcon` | `src/shared/LineItemsEditor.tsx` | components |

`QuoteEditor.tsx` now only has the screen-level state (`lines`, `selected`,
`blanket`, `mode`, save/status handlers) and imports everything above.
`src/pricing/PricingScreen.tsx`'s import of `PriceSide`/`SidePatch` was
repointed from `../quotations/QuoteEditor` to `../shared/LineItemsEditor` in
the same change — it was already reusing that component pre-Step-5, just
from the old location.

## Decisions made
- **Simplified item entry (Dec 2026, Siva's ask: "too complex to add an
  item").** The line editor sheet now shows only: item name, qty, **List
  price**, **Discount %**, **Final price** (per unit). (GST % used to be here
  too; it moved to the GST card — see below.) Dad types a discount *or* a final price and the other is derived and
  shown greyed/italic. No cost side, no Discount/Rate mode switch, no second
  "extra discount" box. Under the hood it is the **same `UILine` sell
  fields** — typing a discount sets `sellMode: "discount"` +
  `sellDisc1` (and clears `sellDisc2`); typing a final price sets
  `sellMode: "direct"` + `sellRate`. That is why old saved quotes open and
  calculate unchanged: a line with an old two-step sell discount
  (`sellDisc2` set) just shows its effective discount (e.g. 10%+10% → 19).
  New lines default to `sellMode: "discount"`, so a list price alone sells
  at list.
- **List price is optional (Dec 2026, Siva's ask: "in rate also give option
  to add list price, not mandatory").** The List price box is labelled
  "(optional)". With it blank, Dad types just the Final price: the Discount %
  box is disabled and blank, the row shows no discount chip, and the hint
  says so. Typing a list price re-enables the discount and the usual
  derive-the-other behaviour. On the customer document a line with no list
  price shows "—" for list price and discount (a stale discount on such a
  line is never printed), and when *no* line has a list price the List
  price and Discount columns start hidden (the column toggles still bring
  them back). No data change: a rate-only line is just `sellMode: "direct"`
  with empty `sellList`, which old quotes could already hold. Helper:
  `hasListPrice()` in `src/shared/lineHelpers.ts`.
- **Cost and profit are no longer shown** in the quote (or invoice) editor:
  the item rows' profit figure, the "Total cost" summary row, and the Profit
  card are gone. Cost fields still exist on `UILine` and old lines keep
  their saved cost values; nothing new writes them. Catalog matching
  (typing, image, voice) now copies the catalog item's list price into
  `sellList` instead of copying cost fields (`costPatchFrom` was removed,
  `listPatchFrom` replaces it). The Pricing catalog itself still stores cost.
- **Blanket discount is now one "Discount for all items" box, sell side
  only** (was Cost/Sell/Both + two discount boxes). Lines with no list price
  are skipped rather than zeroed out.
- **GST on/off is per quote, not per line** — a "GST: Add GST / No GST"
  card in the editor's side panel, saved as `gstEnabled` on the quote
  (missing = on, so old quotes still add GST). Off → every line's GST
  counts as 0 (`toLineInput(l, gstOn)`) and
  the customer document drops its GST row and says "Total" instead of
  "Grand Total". Each line's `gstPct` is kept, so switching back on
  restores it. Convert to Invoice carries the choice over.
- **GST % is set from the GST card, not per item (Dec 2026, Siva's ask).**
  With GST on, the card (`GstCard` in `src/shared/LineItemsEditor.tsx`) has a
  GST % box (default 18) with **Apply GST to All** / **Apply to selected** —
  same pattern as the discount card; it writes each line's `gstPct`, so the
  engine and saved data are unchanged. The line editor sheet no longer has a
  GST % box. A row with GST shows "+ GST ₹x" under its amount.
- **Item selection uses a real checkbox on each row** (was: tap the number
  circle, which nobody found). Selection drives both "Apply to selected"
  buttons.
- **Status / Payment status pills live in the top bar** next to the name
  field (were a side-panel card). The side panel scrolls on its own when
  taller than the window so the GST and Summary cards stay reachable; GST
  sits right under Discount.
- Discounts compound (`list × (1−d1) × (1−d2)`), never add — see
  [BUSINESS.md](../docs/BUSINESS.md).
- Profit is pre-GST; GST is pass-through and never enters it.
- Per-line rounding happens before summing totals (correctness requirement,
  not cosmetic) — see `src/calc/engine.ts`.
- Customer PDF is a rasterized image of the on-screen document (html2canvas
  → jsPDF), not generated text, specifically because jsPDF's built-in fonts
  can't render Telugu item names at all.
- **Catalog autocomplete (Step 4, manual typing):** the line editor's item
  name field shows up to 5 matching catalog items as Dad types (name
  contains, case-insensitive). Picking one fills the line's cost fields
  (`costMode/costList/costDisc1/costDisc2/costRate`) straight from the
  catalog entry — same shape, direct copy. *(Superseded Dec 2026: picking
  now fills the line's List price from the catalog — see "Simplified item
  entry" above.)*
- **Catalog auto-fill for image items is Gemini-matched, not exact-text:**
  the full catalog (id+name) is sent to the image-reading worker alongside
  the photo, and Gemini returns a `catalogId` per scanned line when it finds
  a confident match *by meaning* — tolerant of OCR mistakes, abbreviations,
  and formatting (`sqmm` vs `sq mm`). `catalogMatchFor()` in
  `QuoteEditor.tsx` prefers that id, falling back to `exactMatch()` (plain
  name equality) only when Gemini didn't return one. See
  [pricing.md](pricing.md) for the worker-side prompt change
  (`cf-worker/image-reader.js`'s `buildPrompt()`).
- **Image reader: model selector + verify loop (Dec 2026).** The
  `ImageReaderPanel` now has a model dropdown (default `gemini-3.8-flash`)
  that passes the chosen model to the worker. The worker accepts an optional
  `model` field (falls back to `gemini-3.8-flash`). A conditional second
  pass runs when the first extraction looks shaky (≤2 items or any name
  under 2 chars): it sends the image again with the first-pass results and
  asks Gemini to verify/fix them. The result shows which model was used and
  whether verification ran. Available models: `gemini-3.8-flash` (free),
  `gemini-4-hydrogen` (free), `gemini-3.5-flash-lite` (free),
  `gemini-2.5-flash` (old, kept for fallback). Free-tier limit is ~20 RPD;
  the verify pass costs 1 extra request when it fires.
- **PDF support (Dec 2026).** The image reader also accepts PDF files —
  Gemini handles `application/pdf` as inline data the same way it handles
  images. The file picker accepts `image/*` and `.pdf`. A PDF preview shows
  a red "PDF" badge and the filename (no thumbnail). Multi-page PDFs are
  supported; the prompt tells Gemini to extract items from all pages. Same
  model selector, same verify loop, same catalog matching as images.
- **Catalog auto-fill for voice items stays exact-name-only** — voice
  parsing doesn't go through Gemini, so there's no semantic match available
  there; `exactMatch()` is used directly, same as before.
- *(Superseded Dec 2026 — catalog matches now fill List price, not cost.)*
  Both paths reuse `PriceSide`'s cost fields verbatim; there's no separate
  "catalog price" concept — once picked, it's just the line's cost, editable
  afterward like anything typed by hand.
- **Convert to Invoice (Step 6):** only shown on quotes whose status is
  `accepted`. It copies `lines` into a brand-new, unsaved invoice (via
  `AppRouter.tsx`'s `pendingConvert` hand-off state) and leaves the quote
  itself untouched — not a move, a copy. See [billing.md](billing.md).

## Open questions / not yet decided
- With cost no longer entered, the app can't show profit per quote. If Dad
  wants profit back, it could come from the Pricing catalog's cost for
  matched items rather than a second set of boxes on every line.
- Brand-name normalization (typos creating near-duplicate catalog rows)
  affects matching here too — same open question as in
  [pricing.md](pricing.md).
- Cost-side rounding sequence is tunable, not fully confirmed against a real
  quote from Dad — see [BUSINESS.md](BUSINESS.md).
- Voice input can only add items, not edit existing lines; no undo on the
  last voice action.
