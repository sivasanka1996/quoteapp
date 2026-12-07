import { useMemo, useState } from "react";
import { calcQuote } from "../calc/engine";
import { formatINR } from "../format";
import { CustomerView, type CustomerLine } from "./CustomerView";
import { useCompanySettings } from "../shared/useCompanySettings";
import { useQuotes } from "../shared/useQuotes";
import { StatusPicker } from "../shared/StatusBadge";
import { type UILine, type Customer, type QuoteDoc, type QuoteStatus, gstEnabled } from "../types";
import { ImageReaderPanel } from "../shared/ImageReader";
import { type ReadItem } from "../readImage";
import { VoiceReaderPanel, type VoiceItem } from "../shared/VoiceReader";
import { usePricing } from "../pricing/usePricing";
import { exactMatch } from "../shared/matchCatalog";
import {
  blankLine, toLineInput, listPatchFrom, catalogMatchFor, applyBlanket,
} from "../shared/lineHelpers";
import {
  LineRow, LineEditorSheet, Row, GstCard,
  PlusIcon, CameraIcon, MicIcon,
} from "../shared/LineItemsEditor";
import "./QuoteEditor.css";

// ---- Component ----

interface Props {
  customer: Customer;
  existingQuote: QuoteDoc | null;
  initialItems?: ReadItem[];
  onBack: () => void;
}

type ViewMode = "business" | "customer";

export function QuoteEditor({ customer, existingQuote, initialItems, onBack }: Props) {
  const initLines = (): UILine[] => {
    if (existingQuote) return existingQuote.lines;
    if (initialItems && initialItems.length > 0) {
      return initialItems.map((it) => ({
        ...blankLine(),
        name: it.name,
        qty: String(it.qty || 1),
        sellMode: "direct" as const,
        sellRate: it.rate != null ? String(it.rate) : "",
      }));
    }
    return [];
  };

  const [lines, setLines] = useState<UILine[]>(initLines);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [blanketDisc, setBlanketDisc] = useState("");
  const [mode, setMode] = useState<ViewMode>("business");
  const [pendingShare, setPendingShare] = useState(false);
  const [quoteName, setQuoteName] = useState(existingQuote?.name ?? "");
  const [status, setStatus] = useState<QuoteStatus>(existingQuote?.status ?? "draft");
  const [gstOn, setGstOn] = useState<boolean>(gstEnabled(existingQuote));
  const [quoteId, setQuoteId] = useState<string | undefined>(existingQuote?.id);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [showImageReader, setShowImageReader] = useState(false);
  const [showVoiceReader, setShowVoiceReader] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const { settings: company } = useCompanySettings();
  const { saveQuote } = useQuotes(customer.id);
  const { items: catalogItems } = usePricing();
  const catalogHints = useMemo(
    () => catalogItems.map((c) => ({ id: c.id, name: c.name })),
    [catalogItems]
  );

  const { results, totals } = useMemo(() => {
    const { lines: results, totals } = calcQuote(lines.map((l) => toLineInput(l, gstOn)));
    return { results, totals };
  }, [lines, gstOn]);

  function updateLine(id: number, patch: Partial<UILine>) {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    setSavedAt(null);
  }
  function addLine() {
    const l = blankLine();
    setLines((prev) => [...prev, l]);
    setEditingId(l.id);
    setSavedAt(null);
  }
  function deleteLine(id: number) {
    setLines((prev) => prev.filter((l) => l.id !== id));
    setSelected((prev) => { const s = new Set(prev); s.delete(id); return s; });
    setDeleteId(null);
    setSavedAt(null);
  }
  function toggleSelect(id: number) {
    setSelected((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });
  }
  function toggleSelectAll() {
    setSelected(selected.size === lines.length ? new Set() : new Set(lines.map((l) => l.id)));
  }
  function applyBlanketToAll() {
    setLines((prev) => prev.map((l) => ({ ...l, ...applyBlanket(l, blanketDisc) })));
    setSavedAt(null);
  }
  function applyBlanketToSelected() {
    setLines((prev) => prev.map((l) => (selected.has(l.id) ? { ...l, ...applyBlanket(l, blanketDisc) } : l)));
    setSavedAt(null);
  }
  function applyGstToAll(pct: string) {
    setLines((prev) => prev.map((l) => ({ ...l, gstPct: pct })));
    setSavedAt(null);
  }
  function applyGstToSelected(pct: string) {
    setLines((prev) => prev.map((l) => (selected.has(l.id) ? { ...l, gstPct: pct } : l)));
    setSavedAt(null);
  }

  function handleAddFromVoice(voiceItem: VoiceItem) {
    const match = exactMatch(catalogItems, voiceItem.name);
    setLines((prev) => [...prev, {
      ...blankLine(),
      name: voiceItem.name,
      qty: String(voiceItem.qty || 1),
      sellMode: "direct" as const,
      sellRate: voiceItem.rate != null ? String(voiceItem.rate) : "",
      ...(match ? listPatchFrom(match) : {}),
    }]);
    setSavedAt(null);
  }

  function handleAddFromImage(readItems: ReadItem[]) {
    const newLines: UILine[] = readItems.map((it) => {
      const match = catalogMatchFor(catalogItems, it);
      return {
        ...blankLine(),
        name: it.name,
        qty: String(it.qty || 1),
        sellMode: "direct" as const,
        sellRate: it.rate != null ? String(it.rate) : "",
        ...(match ? listPatchFrom(match) : {}),
      };
    });
    setLines((prev) => [...prev, ...newLines]);
    setSavedAt(null);
  }

  async function handleSave() {
    setSaving(true);
    const id = await saveQuote(
      customer.name,
      quoteName || "Untitled",
      lines,
      totals.totalSale,
      status,
      gstOn,
      quoteId
    );
    setQuoteId(id);
    setSaving(false);
    setSavedAt(Date.now());
  }

  function handleGstChange(on: boolean) {
    setGstOn(on);
    setSavedAt(null);
  }

  function handleStatusChange(s: QuoteStatus) {
    setStatus(s);
    setSavedAt(null);
  }

  const allSelected = lines.length > 0 && selected.size === lines.length;
  const someSelected = selected.size > 0 && !allSelected;

  const customerLines: CustomerLine[] = lines.map((l, i) => {
    const listPrice = parseFloat(l.sellList) || null;
    let sellDisc1 = "", sellDisc2 = "";
    // No list price → no discount on the customer's document (list price is optional)
    if (listPrice && l.sellMode === "discount") { sellDisc1 = l.sellDisc1; sellDisc2 = l.sellDisc2; }
    else if (listPrice && results[i].resolvedSell > 0) {
      const d = (1 - results[i].resolvedSell / listPrice) * 100;
      sellDisc1 = d > 0 ? d.toFixed(2) : "";
    }
    return { name: l.name, qty: parseInt(l.qty) || 0, listPrice, sellDisc1, sellDisc2, result: results[i] };
  });

  if (mode === "customer") {
    return (
      <CustomerView
        lines={customerLines}
        totals={totals}
        showGst={gstOn}
        company={company}
        customerName={customer.name}
        quoteName={quoteName || "Quotation"}
        autoShare={pendingShare}
        onShareHandled={() => setPendingShare(false)}
        onClose={() => setMode("business")}
      />
    );
  }

  const editing = lines.find((l) => l.id === editingId) ?? null;
  const editingIndex = editing ? lines.findIndex((l) => l.id === editing.id) : -1;

  return (
    <div className="qe">
      <div className="qe-top">
        <button className="qe-back" onClick={onBack} aria-label="Back to quotes">←</button>
        <div className="qe-title-wrap">
          <span className="qe-customer">{customer.name}</span>
          <input
            className="qe-name"
            value={quoteName}
            placeholder="Quote name / label"
            onChange={(e) => { setQuoteName(e.target.value); setSavedAt(null); }}
            aria-label="Quote name"
          />
        </div>
        <div className="qe-top-status">
          <StatusPicker status={status} onChange={handleStatusChange} />
        </div>
        <div className="qe-top-actions">
          <div className="qe-viewtoggle" role="group" aria-label="View">
            <button className="is-active" aria-pressed="true">Business</button>
            <button onClick={() => setMode("customer")} aria-pressed="false">Customer</button>
          </div>
          <button className="qe-save" onClick={handleSave} disabled={saving}>
            {saving ? "Saving…" : savedAt ? "Saved ✓" : quoteId ? "Update" : "Save"}
          </button>
        </div>
      </div>

      <div className="qe-grid">
        <main className="qe-main">
          <div className="qe-items-head">
            <h2>Items</h2>
            <span className="qe-items-count">
              {lines.length} item{lines.length === 1 ? "" : "s"}
              {selected.size > 0 && ` · ${selected.size} selected`}
            </span>
          </div>

          {lines.length === 0 ? (
            <div className="qe-empty">
              <p className="qe-empty-title">No items yet</p>
              <p className="qe-empty-sub">
                Add them by hand, from a photo of the order list, or by speaking.
              </p>
              <div className="qe-empty-actions">
                <button className="qe-add qe-add-primary" onClick={addLine}>+ Add Item</button>
                <button className="qe-add" onClick={() => setShowImageReader(true)}>Read from Image / PDF</button>
                <button className="qe-add" onClick={() => setShowVoiceReader(true)}>Add by Voice</button>
              </div>
            </div>
          ) : (
            <>
              {lines.length > 1 && (
                <label className="qe-selectall">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(el) => { if (el) el.indeterminate = someSelected; }}
                    onChange={toggleSelectAll}
                  />
                  <span>{allSelected ? "Deselect all" : "Select all"}</span>
                </label>
              )}

              <div className="qe-rows">
                {lines.map((l, i) => (
                  <LineRow
                    key={l.id}
                    index={i + 1}
                    line={l}
                    result={results[i]}
                    selected={selected.has(l.id)}
                    confirmingDelete={deleteId === l.id}
                    onToggleSelect={() => toggleSelect(l.id)}
                    onEdit={() => setEditingId(l.id)}
                    onAskDelete={() => setDeleteId(l.id)}
                    onCancelDelete={() => setDeleteId(null)}
                    onConfirmDelete={() => deleteLine(l.id)}
                  />
                ))}
              </div>

              <div className="qe-addrow">
                <button className="qe-add" onClick={addLine}>
                  <PlusIcon /> Add Item
                </button>
                <button className="qe-add qe-add-soft" onClick={() => setShowImageReader(true)}>
                  <CameraIcon /> Read Image / PDF
                </button>
                <button className="qe-add qe-add-soft" onClick={() => setShowVoiceReader(true)}>
                  <MicIcon /> Add by Voice
                </button>
              </div>
            </>
          )}
        </main>

        <aside className="qe-aside">
          <section className="qe-card">
            <h3>Discount for all items</h3>
            <input
              className="qe-input num"
              value={blanketDisc}
              placeholder="Discount % — e.g. 20"
              inputMode="decimal"
              aria-label="Discount percent"
              onChange={(e) => setBlanketDisc(e.target.value)}
            />
            <button
              className="qe-btn-primary"
              onClick={applyBlanketToAll}
              disabled={lines.length === 0}
            >
              Apply to All
            </button>
            <button
              className="qe-btn-ghost"
              onClick={applyBlanketToSelected}
              disabled={selected.size === 0}
            >
              Apply to selected{selected.size > 0 ? ` (${selected.size})` : ""}
            </button>
            <p className="qe-note">Taken off each item's list price. Items without a list price are skipped.</p>
          </section>

          <GstCard
            on={gstOn}
            onToggle={handleGstChange}
            selectedCount={selected.size}
            lineCount={lines.length}
            onApplyAll={applyGstToAll}
            onApplySelected={applyGstToSelected}
          />

          <section className="qe-card">
            <h3>Summary</h3>
            <dl className="qe-summary">
              <Row label="Subtotal" value={formatINR(totals.totalSale)} tone="sell" />
              {gstOn && <Row label="GST" value={formatINR(totals.totalGst)} tone="gst" />}
              <Row label="Grand total" value={formatINR(totals.grandTotal)} strong />
            </dl>
          </section>


          <button
            className="qe-btn-primary qe-btn-big"
            onClick={() => setMode("customer")}
            disabled={lines.length === 0}
          >
            Send to Customer
          </button>
          <button
            className="qe-btn-soft qe-btn-big"
            onClick={() => { setPendingShare(true); setMode("customer"); }}
            disabled={lines.length === 0}
          >
            Share as PDF / WhatsApp
          </button>
        </aside>
      </div>

      {/* Mobile-only sticky footer — total and save always reachable */}
      <div className="qe-stickybar">
        <div className="qe-stickybar-total">
          <span>Grand total</span>
          <strong className="tnum">{formatINR(totals.grandTotal)}</strong>
        </div>
        <button className="qe-save" onClick={handleSave} disabled={saving}>
          {saving ? "Saving…" : savedAt ? "Saved ✓" : quoteId ? "Update" : "Save"}
        </button>
      </div>

      {editing && (
        <LineEditorSheet
          line={editing}
          index={editingIndex + 1}
          result={results[editingIndex]}
          catalogItems={catalogItems}
          onChange={(patch) => updateLine(editing.id, patch)}
          onDelete={() => { deleteLine(editing.id); setEditingId(null); }}
          onClose={() => setEditingId(null)}
        />
      )}

      {showImageReader && (
        <ImageReaderPanel
          onAdd={handleAddFromImage}
          onClose={() => setShowImageReader(false)}
          catalog={catalogHints}
        />
      )}
      {showVoiceReader && (
        <VoiceReaderPanel onAdd={handleAddFromVoice} onClose={() => setShowVoiceReader(false)} />
      )}
    </div>
  );
}
