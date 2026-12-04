import { useMemo, useState } from "react";
import { type LineResult } from "../calc/engine";
import { formatINR } from "../format";
import { type UILine, type ItemDoc } from "../types";
import { findMatches } from "./matchCatalog";
import {
  discountLabel, listPatchFrom, discountFieldValue, finalPriceFieldValue,
  discountPatch, finalPricePatch, hasListPrice,
} from "./lineHelpers";

// Line-items editing components — shared by Quotations' QuoteEditor and
// Billing's InvoiceEditor. Both work on the same UILine[] shape with the
// same calc engine, price entry UI, and catalog matching; this file is that
// one screen used twice, not a hypothetical abstraction. The pure
// (non-component) helpers these build on live in lineHelpers.ts instead of
// here, split out for react-refresh/only-export-components — see
// docs/quotations.md and docs/billing.md for the full code map.

// ---- Collapsed row ----
// Reuses QuoteEditor.css's "qe-*" classes — already globally bundled
// (QuoteEditor.tsx is unconditionally imported by AppRouter.tsx), same
// pattern PricingScreen already relies on for its sheet styles.

export function LineRow({
  index, line: l, result: r, selected,
  confirmingDelete, onToggleSelect, onEdit,
  onAskDelete, onCancelDelete, onConfirmDelete,
}: {
  index: number; line: UILine; result: LineResult; selected: boolean;
  confirmingDelete: boolean;
  onToggleSelect: () => void; onEdit: () => void;
  onAskDelete: () => void; onCancelDelete: () => void; onConfirmDelete: () => void;
}) {
  const qty = parseInt(l.qty) || 0;
  const disc = l.sellMode === "discount" && hasListPrice(l) ? discountLabel(l.sellDisc1, l.sellDisc2) : "";
  const noRate = r.resolvedSell <= 0;
  const unnamed = l.name.trim() === "";

  return (
    <div className={"qe-row" + (selected ? " is-selected" : "")}>
      <input
        type="checkbox"
        className="qe-row-check"
        checked={selected}
        onChange={onToggleSelect}
        aria-label={`Select item ${index}`}
        title="Select for discount / GST"
      />
      <span className="qe-row-num">{index}</span>

      <button className="qe-row-main" onClick={onEdit}>
        <span className="qe-row-name">
          {unnamed ? <em>Unnamed item</em> : l.name}
        </span>
        <span className="qe-row-meta">
          <span className="tnum">
            {qty} × {formatINR(r.resolvedSell, 2)}
          </span>
          {disc && <span className="qe-chip">{disc}</span>}          {noRate && <span className="qe-chip qe-chip-warn">no price</span>}
        </span>
      </button>

      <span className="qe-row-amt">
        <span className="qe-row-amount tnum">{formatINR(r.lineSaleTotal)}</span>
        {r.gstAmount > 0 && (
          <span className="qe-row-gst tnum">+ GST {formatINR(r.gstAmount)}</span>
        )}
      </span>

      {confirmingDelete ? (
        <span className="qe-row-confirm">
          <button className="qe-del-yes" onClick={onConfirmDelete}>Delete</button>
          <button className="qe-del-no" onClick={onCancelDelete}>Cancel</button>
        </span>
      ) : (
        <span className="qe-row-tools">
          <button className="qe-icon-btn" onClick={onEdit} aria-label={`Edit item ${index}`}>
            <PencilIcon />
          </button>
          <button
            className="qe-icon-btn qe-icon-danger"
            onClick={onAskDelete}
            aria-label={`Delete item ${index}`}
          >
            <TrashIcon />
          </button>
        </span>
      )}
    </div>
  );
}

// ---- Line editor bottom sheet ----

export function LineEditorSheet({
  line: l, index, result: r, catalogItems, onChange, onDelete, onClose,
}: {
  line: UILine; index: number; result: LineResult; catalogItems: ItemDoc[];
  onChange: (patch: Partial<UILine>) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const suggestions = useMemo(() => findMatches(catalogItems, l.name), [catalogItems, l.name]);

  function pickCatalogItem(item: ItemDoc) {
    onChange({ name: item.name, ...listPatchFrom(item) });
    setShowSuggestions(false);
  }

  // Which of the two boxes Dad typed in — the other one is the derived one
  const typedFinal = l.sellMode === "direct";
  // List price is optional: with none, Dad just types the final price and
  // there is no discount (a discount on no list price would mean ₹0).
  const hasList = hasListPrice(l);

  return (
    <div
      className="qe-sheet-overlay"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="qe-sheet" role="dialog" aria-label={`Edit item ${index}`}>
        <div className="qe-sheet-head">
          <span className="qe-sheet-title">Item {index}</span>
          <button className="qe-sheet-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="qe-sheet-body">
          <label className="qe-field qe-field-autocomplete">
            <span>Item name</span>
            <input
              className="qe-input"
              value={l.name}
              placeholder="size / item"
              autoFocus
              onChange={(e) => { onChange({ name: e.target.value }); setShowSuggestions(true); }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setShowSuggestions(false)}
            />
            {showSuggestions && suggestions.length > 0 && (
              <ul className="qe-suggest">
                {suggestions.map((m) => (
                  <li key={m.id}>
                    <button type="button" onMouseDown={(e) => { e.preventDefault(); pickCatalogItem(m); }}>
                      <span className="qe-suggest-name">{m.name}</span>
                      {m.brand && <span className="qe-suggest-brand">{m.brand}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </label>

          <label className="qe-field qe-field-third">
            <span>Qty</span>
            <input
              className="qe-input num"
              value={l.qty}
              inputMode="numeric"
              placeholder="0"
              onChange={(e) => onChange({ qty: e.target.value })}
            />
          </label>

          <div className="qe-price">
            <label className="qe-field">
              <span>List price <em className="qe-optional">(optional)</em></span>
              <input
                className="qe-input num"
                value={l.sellList}
                placeholder="optional"
                inputMode="decimal"
                onChange={(e) => onChange({ sellList: e.target.value })}
              />
            </label>
            <label className={"qe-field" + (typedFinal || !hasList ? " is-derived" : "")}>
              <span>Discount %</span>
              <input
                className="qe-input num"
                value={hasList ? discountFieldValue(l) : ""}
                placeholder={hasList ? "e.g. 20" : "—"}
                disabled={!hasList}
                inputMode="decimal"
                onChange={(e) => onChange(discountPatch(e.target.value))}
              />
            </label>
            <label className={"qe-field" + (typedFinal ? "" : " is-derived")}>
              <span>Final price</span>
              <input
                className="qe-input num"
                value={finalPriceFieldValue(l)}
                placeholder="per unit"
                inputMode="decimal"
                onChange={(e) => onChange(finalPricePatch(e.target.value))}
              />
            </label>
          </div>
          <p className="qe-price-hint">
            {hasList
              ? <>Enter a discount <em>or</em> a final price — the other fills in.</>
              : <>Just enter the final price. Add a list price only if you want a discount shown.</>}
          </p>

          <div className="qe-sheet-foot-stats">
            <div className="qe-stat">
              <span>Amount</span>
              <strong className="tnum">{formatINR(r.lineSaleTotal)}</strong>
            </div>
          </div>
        </div>

        <div className="qe-sheet-actions">
          {confirmDelete ? (
            <>
              <span className="qe-sheet-confirm">Delete this item?</span>
              <button className="qe-del-yes" onClick={onDelete}>Delete</button>
              <button className="qe-del-no" onClick={() => setConfirmDelete(false)}>Cancel</button>
            </>
          ) : (
            <>
              <button className="qe-btn-danger" onClick={() => setConfirmDelete(true)}>
                Delete item
              </button>
              <button className="qe-btn-primary" onClick={onClose}>Done</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ---- GST on/off toggle (quote / invoice level) ----

export function GstToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="qe-seg" role="group" aria-label="GST">
      <button className={on ? "is-active" : ""} aria-pressed={on} onClick={() => onChange(true)}>
        Add GST
      </button>
      <button className={!on ? "is-active" : ""} aria-pressed={!on} onClick={() => onChange(false)}>
        No GST
      </button>
    </div>
  );
}

// GST card: on/off toggle plus a GST % applied to all items or the selected ones
// (replaces the old per-item GST box in the line editor).
export function GstCard({ on, onToggle, selectedCount, lineCount, onApplyAll, onApplySelected }: {
  on: boolean; onToggle: (on: boolean) => void;
  selectedCount: number; lineCount: number;
  onApplyAll: (pct: string) => void; onApplySelected: (pct: string) => void;
}) {
  const [pct, setPct] = useState("18");
  const valid = pct.trim() !== "" && !isNaN(parseFloat(pct));
  return (
    <section className="qe-card">
      <h3>GST</h3>
      <GstToggle on={on} onChange={onToggle} />
      {on && (
        <>
          <input
            className="qe-input num"
            value={pct}
            placeholder="GST % — e.g. 18"
            inputMode="decimal"
            aria-label="GST percent"
            onChange={(e) => setPct(e.target.value)}
          />
          <button className="qe-btn-primary" onClick={() => onApplyAll(pct.trim())} disabled={lineCount === 0 || !valid}>
            Apply GST to All
          </button>
          <button className="qe-btn-ghost" onClick={() => onApplySelected(pct.trim())} disabled={selectedCount === 0 || !valid}>
            Apply to selected{selectedCount > 0 ? ` (${selectedCount})` : ""}
          </button>
          <p className="qe-note">Tick items in the list to set GST on just those. Use 0 for items with no GST.</p>
        </>
      )}
    </section>
  );
}

// ---- Price side ----

export interface SidePatch { mode?: "discount" | "direct"; list?: string; disc1?: string; disc2?: string; rate?: string; }

export function PriceSide({ kind, label, mode, list, disc1, disc2, rate, resolved, total, onChange }: {
  kind: "cost" | "sell"; label: string; mode: "discount" | "direct";
  list: string; disc1: string; disc2: string; rate: string;
  resolved: number; total: number; onChange: (p: SidePatch) => void;
}) {
  const emptyRate = mode === "direct" && rate.trim() === "";
  return (
    <div className={"qe-side qe-side-" + kind}>
      <div className="qe-side-top">
        <span className="qe-side-label">{label}</span>
        <div className="qe-seg qe-seg-sm" role="group" aria-label={`${kind} pricing mode`}>
          <button
            className={mode === "discount" ? "is-active" : ""}
            aria-pressed={mode === "discount"}
            onClick={() => onChange({ mode: "discount" })}
          >
            Discount
          </button>
          <button
            className={mode === "direct" ? "is-active" : ""}
            aria-pressed={mode === "direct"}
            onClick={() => onChange({ mode: "direct" })}
          >
            Rate
          </button>
        </div>
      </div>

      {mode === "discount" ? (
        <div className="qe-side-inputs">
          <label className="qe-field">
            <span>List price</span>
            <input className="qe-input num" value={list} placeholder="0" inputMode="numeric"
              onChange={(e) => onChange({ list: e.target.value })} />
          </label>
          <label className="qe-field">
            <span>Discount %</span>
            <input className="qe-input num" value={disc1} placeholder="e.g. 64.7" inputMode="decimal"
              onChange={(e) => onChange({ disc1: e.target.value })} />
          </label>
          <label className="qe-field">
            <span>Extra disc %</span>
            <input className="qe-input num" value={disc2} placeholder="e.g. 2" inputMode="decimal"
              onChange={(e) => onChange({ disc2: e.target.value })} />
          </label>
        </div>
      ) : (
        <div className="qe-side-inputs">
          {kind === "sell" && (
            <label className="qe-field">
              <span>List price (optional)</span>
              <input className="qe-input num" value={list} placeholder="for discount %" inputMode="numeric"
                onChange={(e) => onChange({ list: e.target.value })} />
            </label>
          )}
          <label className="qe-field">
            <span>Rate / unit</span>
            <input
              className={"qe-input num" + (emptyRate ? " is-warn" : "")}
              value={rate} placeholder="enter rate" inputMode="numeric"
              onChange={(e) => onChange({ rate: e.target.value })}
            />
          </label>
        </div>
      )}

      <div className="qe-side-resolved">
        {emptyRate ? (
          <span className="qe-warn-text">⚠ no rate entered — counts as ₹0</span>
        ) : (
          <>
            <span>{formatINR(resolved, 2)} <em>/ unit</em></span>
            <span className="tnum">= {formatINR(total)}</span>
          </>
        )}
      </div>
    </div>
  );
}

// ---- Generic summary row (cost/sell/GST/total dl rows) ----

export function Row({ label, value, tone, strong }: {
  label: string; value: string; tone?: "cost" | "sell" | "gst"; strong?: boolean;
}) {
  return (
    <div className={"qe-summary-row" + (strong ? " is-strong" : "")}>
      <dt className={tone ? `is-${tone}` : ""}>{label}</dt>
      <dd className="tnum">{value}</dd>
    </div>
  );
}

// ---- Icons ----

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function PencilIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke}>
      <path d="M4 20h4l10-10-4-4L4 16z" />
      <path d="M13.5 6.5l4 4" />
    </svg>
  );
}

export function TrashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke}>
      <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6" />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function CameraIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke}>
      <path d="M4 8.5h3l1.5-2h7L17 8.5h3v11H4z" />
      <circle cx="12" cy="14" r="3.2" />
    </svg>
  );
}

export function MicIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" {...stroke}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 12a6.5 6.5 0 0013 0M12 18.5V21" />
    </svg>
  );
}
