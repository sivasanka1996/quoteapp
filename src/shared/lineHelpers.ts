import { type LineInput, resolvePrice } from "../calc/engine";
import { toPriceMode } from "./priceMode";
import { type UILine, type ItemDoc } from "../types";
import { type ReadItem } from "../readImage";
import { exactMatch } from "./matchCatalog";

// Pure line-item helpers — shared by QuoteEditor and InvoiceEditor via
// LineItemsEditor.tsx. Split into its own file (not exported alongside the
// components) because of react-refresh/only-export-components — same
// reason priceMode.ts exists. See docs/quotations.md / docs/billing.md.

let nextId = 1;
export function blankLine(): UILine {
  return {
    id: nextId++, name: "", qty: "",
    costMode: "discount", costList: "", costDisc1: "", costDisc2: "", costRate: "",
    sellMode: "discount", sellList: "", sellDisc1: "", sellDisc2: "", sellRate: "",
    gstPct: "18",
  };
}

/**
 * `gstOn` is the quote/invoice-level "Add GST" toggle — when off, every
 * line's GST counts as 0 (the per-line gstPct is kept, so switching it back
 * on restores it). See docs/quotations.md.
 */
export function toLineInput(l: UILine, gstOn = true): LineInput {
  return {
    name: l.name, qty: parseInt(l.qty) || 0,
    cost: toPriceMode(l.costMode, l.costList, l.costDisc1, l.costDisc2, l.costRate),
    sell: toPriceMode(l.sellMode, l.sellList, l.sellDisc1, l.sellDisc2, l.sellRate),
    gstPct: gstOn ? parseFloat(l.gstPct) || 0 : 0,
  };
}

// ---- Simplified sell-side entry ----
// The line editor shows only List price, Discount % and Final price. Dad
// types either the discount or the final price; the other one is derived
// and shown. Under the hood this is still the same UILine sell fields:
// typing a discount sets sellMode "discount", typing a final price sets
// sellMode "direct" — so old saved lines read and calculate unchanged.

/** Trim a number to at most 2 decimals, no trailing zeros: 12.5, 64.7, 100 */
function short(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** Per-unit price the customer pays, from the line's sell fields. */
export function finalPriceOf(l: UILine): number {
  return resolvePrice(toPriceMode(l.sellMode, l.sellList, l.sellDisc1, l.sellDisc2, l.sellRate));
}

/** What the Discount % box shows: typed value, or derived from list vs final price. */
export function discountFieldValue(l: UILine): string {
  if (l.sellMode === "discount" && !l.sellDisc2.trim()) return l.sellDisc1;
  const list = parseFloat(l.sellList) || 0;
  const final = finalPriceOf(l);
  if (list <= 0 || final <= 0) return "";
  const d = (1 - final / list) * 100;
  return d > 0 ? short(d) : "";
}

/** What the Final price box shows: typed value, or derived from list and discount. */
export function finalPriceFieldValue(l: UILine): string {
  if (l.sellMode === "direct") return l.sellRate;
  if (!(parseFloat(l.sellList) > 0)) return "";
  return short(finalPriceOf(l));
}

/**
 * List price is optional. Without one, the line is rate-only: Dad types just
 * the final price and no discount is shown or allowed (a discount on no list
 * price would price the line at ₹0).
 */
export function hasListPrice(l: UILine): boolean {
  return parseFloat(l.sellList) > 0;
}

/** Dad typed a discount → final price is derived from it. */
export function discountPatch(value: string): Partial<UILine> {
  return { sellMode: "discount", sellDisc1: value, sellDisc2: "" };
}

/** Dad typed a final price → discount is derived from it. */
export function finalPricePatch(value: string): Partial<UILine> {
  return { sellMode: "direct", sellRate: value };
}

/** The catalog's list price is the maker's list — same number on the sell side. */
export function listPatchFrom(item: ItemDoc): Partial<UILine> {
  return item.costList.trim() ? { sellList: item.costList } : {};
}

/**
 * The catalog item for a scanned line: prefer Gemini's own `catalogId`
 * match (it saw the full catalog and can handle OCR noise / abbreviations),
 * falling back to a plain exact-name match if that's absent or stale.
 */
export function catalogMatchFor(catalogItems: ItemDoc[], it: ReadItem): ItemDoc | null {
  const byId = it.catalogId ? catalogItems.find((c) => c.id === it.catalogId) : undefined;
  return byId ?? exactMatch(catalogItems, it.name);
}

/** "64.7% + 2%" for display, or "" when there is no discount */
export function discountLabel(d1: string, d2: string): string {
  const v1 = parseFloat(d1), v2 = parseFloat(d2);
  if (!v1 && !v2) return "";
  if (v1 && v2) return `${v1}% + ${v2}%`;
  return `${v1 || v2}% off`;
}

/**
 * Blanket discount: one discount % applied to the selling price of every
 * chosen line. Lines with no list price are left alone — a discount on a
 * missing list price would zero the line out.
 */
export function applyBlanket(l: UILine, disc: string): Partial<UILine> {
  if (!hasListPrice(l)) return {};
  return discountPatch(disc);
}
