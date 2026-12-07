import { useRef, useState } from "react";
import { readImageItems, type ReadItem, type CatalogHint, GEMINI_MODELS, type GeminiModelId } from "../readImage";
import "./ImageReader.css";

interface Props {
  onAdd: (items: ReadItem[]) => void;
  onClose: () => void;
  /** Existing Pricing catalog items — when given, Gemini also matches each extracted line against them. */
  catalog?: CatalogHint[];
}

type Stage = "idle" | "camera" | "reading" | "confirming" | "error";

interface ConfirmItem extends ReadItem {
  _id: number;
  checked: boolean;
}

let _itemSeq = 0;

export function ImageReaderPanel({ onAdd, onClose, catalog }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [isPdf, setIsPdf] = useState(false);
  const [fileName, setFileName] = useState("");
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState("");
  const [items, setItems] = useState<ConfirmItem[]>([]);
  const [notes, setNotes] = useState("");
  const [model, setModel] = useState<GeminiModelId>("gemini-3.8-flash");
  const [resultInfo, setResultInfo] = useState<{ model?: string; passes?: number }>({});

  function stopCamera() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  async function openCamera() {
    setError("");
    setStage("camera");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
    } catch {
      setStage("idle");
      setError("Camera not available — please use 'Choose image' below.");
    }
  }

  function capturePhoto() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      stopCamera();
      const url = URL.createObjectURL(blob);
      setImageUrl(url);
      setImageBlob(blob);
      setIsPdf(false);
      setFileName("");
      setStage("idle");
      setItems([]);
      setNotes("");
    }, "image/jpeg", 0.92);
  }

  function handleFileChange(file: File) {
    stopCamera();
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    const pdf = file.type === "application/pdf";
    setImageUrl(pdf ? null : URL.createObjectURL(file));
    setImageBlob(file);
    setIsPdf(pdf);
    setFileName(file.name);
    setStage("idle");
    setItems([]);
    setError("");
    setNotes("");
  }

  async function handleRead() {
    if (!imageBlob) return;
    setStage("reading");
    setError("");
    try {
      const file = imageBlob instanceof File
        ? imageBlob
        : new File([imageBlob], "photo.jpg", { type: "image/jpeg" });
      const result = await readImageItems(file, catalog, model);
      setItems(result.items.map((it) => ({ ...it, _id: _itemSeq++, checked: true })));
      setNotes(result.notes ?? "");
      setResultInfo({ model: result.model, passes: result.passes });
      setStage("confirming");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reading failed. Please try again.");
      setStage("error");
    }
  }

  function patchItem(id: number, patch: Partial<ConfirmItem>) {
    setItems((prev) => prev.map((x) => (x._id === id ? { ...x, ...patch } : x)));
  }

  function handleAdd() {
    onAdd(items.filter((it) => it.checked));
    stopCamera();
    onClose();
  }

  function handleClose() {
    stopCamera();
    onClose();
  }

  const checkedCount = items.filter((it) => it.checked).length;

  return (
    <div className="ir-overlay" onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}>
      <div className="ir-panel">
        <div className="ir-header">
          <span className="ir-title">Read from image / PDF</span>
          <button className="ir-close" onClick={handleClose}>✕</button>
        </div>

        {/* Live camera view */}
        {stage === "camera" && (
          <div className="ir-camera-view">
            <video ref={videoRef} className="ir-video" playsInline muted autoPlay />
            <canvas ref={canvasRef} style={{ display: "none" }} />
            <button className="ir-capture-btn" onClick={capturePhoto}>📸 Capture</button>
            <button className="ir-cancel-cam" onClick={() => { stopCamera(); setStage("idle"); }}>Cancel</button>
          </div>
        )}

        {/* Idle: no image yet */}
        {stage === "idle" && !imageUrl && !isPdf && (
          <div className="ir-prompt">
            <button className="ir-camera-btn" onClick={openCamera}>
              📷 Take photo
            </button>
            <label className="ir-gallery-btn">
              🖼 Choose image or PDF
              <input
                type="file"
                accept="image/*,.pdf,application/pdf"
                style={{ display: "none" }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileChange(f); e.target.value = ""; }}
              />
            </label>
            {error && <p className="ir-hint" style={{ color: "#dc2626" }}>{error}</p>}
            <p className="ir-hint">Supports images, PDFs, Telugu &amp; English</p>
          </div>
        )}

        {/* Image / PDF preview */}
        {(imageUrl || isPdf) && stage !== "camera" && (
          <div className="ir-preview-wrap">
            {isPdf ? (
              <div className="ir-pdf-preview">
                <span className="ir-pdf-icon">PDF</span>
                <span className="ir-pdf-name">{fileName}</span>
              </div>
            ) : (
              <img className="ir-preview" src={imageUrl!} alt="Selected" />
            )}
            <div className="ir-retake-row">
              {!isPdf && <button className="ir-retake" onClick={openCamera}>📷 Retake</button>}
              <label className="ir-retake">
                🖼 {isPdf ? "Change file" : "Gallery"}
                <input type="file" accept="image/*,.pdf,application/pdf" style={{ display: "none" }}
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileChange(f); e.target.value = ""; }} />
              </label>
            </div>
          </div>
        )}

        {(imageUrl || isPdf) && stage === "idle" && (
          <div className="ir-read-row">
            <select
              className="ir-model-select"
              value={model}
              onChange={(e) => setModel(e.target.value as GeminiModelId)}
            >
              {GEMINI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
            <button className="ir-read-btn" onClick={handleRead}>Read items from {isPdf ? "PDF" : "image"}</button>
          </div>
        )}

        {stage === "reading" && (
          <div className="ir-loading"><span className="ir-spinner" />Reading image…</div>
        )}

        {stage === "error" && (
          <div className="ir-error">
            <span>⚠ {error}</span>
            <button className="ir-retry-btn" onClick={handleRead}>Retry</button>
          </div>
        )}

        {stage === "confirming" && items.length === 0 && (
          <div className="ir-empty">
            No items found — try a clearer photo or add items manually.
            {notes && <div className="ir-empty-notes">{notes}</div>}
          </div>
        )}

        {stage === "confirming" && items.length > 0 && (
          <div className="ir-confirm">
            <div className="ir-confirm-hd">Found {items.length} item{items.length !== 1 ? "s" : ""} — review and add:</div>
            <div className="ir-result-meta">
              {resultInfo.model && <span>{resultInfo.model}</span>}
              {resultInfo.passes === 2 && <span className="ir-verified-badge">Verified</span>}
            </div>
            {notes && <div className="ir-notes">Note: {notes}</div>}
            <div className="ir-items">
              {items.map((it) => (
                <div key={it._id} className={"ir-item" + (it.checked ? "" : " ir-item-unchecked")}>
                  <input type="checkbox" className="ir-item-check" checked={it.checked}
                    onChange={(e) => patchItem(it._id, { checked: e.target.checked })} />
                  <input className="ir-item-name" value={it.name} placeholder="Item name"
                    onChange={(e) => patchItem(it._id, { name: e.target.value })} />
                  <label className="ir-item-field">
                    <span>Qty</span>
                    <input className="ir-item-num" value={it.qty} inputMode="numeric"
                      onChange={(e) => patchItem(it._id, { qty: parseInt(e.target.value) || 0 })} />
                  </label>
                  <label className="ir-item-field">
                    <span>Rate</span>
                    <input className="ir-item-num" value={it.rate ?? ""} inputMode="decimal" placeholder="—"
                      onChange={(e) => patchItem(it._id, { rate: e.target.value.trim() === "" ? null : parseFloat(e.target.value) || null })} />
                  </label>
                </div>
              ))}
            </div>
            <button className="ir-add-btn" disabled={checkedCount === 0} onClick={handleAdd}>
              Add {checkedCount} item{checkedCount !== 1 ? "s" : ""} to quote
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
