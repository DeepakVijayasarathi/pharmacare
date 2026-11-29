import { useEffect, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  FileImage,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { recognizeMedicineLabel, type OcrResult } from "./ocr";
import type { MedicineInput } from "./types";

export function OcrScanner({
  onClose,
  onUse,
}: {
  onClose: () => void;
  onUse: (fields: Partial<MedicineInput>) => void;
}) {
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState("");
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("");
  const [result, setResult] = useState<OcrResult>();
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function pick(selected?: File) {
    if (!selected) return;
    if (!selected.type.startsWith("image/")) {
      setError("Please choose a JPG, PNG or camera image.");
      return;
    }
    if (selected.size > 12 * 1024 * 1024) {
      setError("Image must be smaller than 12 MB.");
      return;
    }
    setFile(selected);
    setResult(undefined);
    setError("");
    setProgress(0);
  }
  async function scan() {
    if (!file) return;
    setError("");
    setStatus("Preparing OCR");
    try {
      setResult(
        await recognizeMedicineLabel(file, (value, label) => {
          setProgress(value);
          setStatus(label.replace(/_/g, " "));
        }),
      );
    } catch {
      setError(
        "The label could not be read. Try a sharper image with the package filling the frame.",
      );
    } finally {
      setStatus("");
    }
  }
  return (
    <div className="modal-backdrop">
      <div
        className="modal scanner-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="scanner-title"
      >
        <div className="modal-head scanner-head">
          <div>
            <span className="eyebrow">
              <Sparkles size={13} /> SMART CAPTURE
            </span>
            <h2 id="scanner-title">Scan medicine label</h2>
            <p>
              Take a clear photo. OCR runs locally in your browser, then you
              confirm every field.
            </p>
          </div>
          <button onClick={onClose} aria-label="Close">
            <X />
          </button>
        </div>
        <div className="scanner-body">
          <div className="scanner-steps">
            <span className={file ? "done" : "current"}>
              <i>1</i>Capture
            </span>
            <span className={result ? "done" : file ? "current" : ""}>
              <i>2</i>Read label
            </span>
            <span className={result ? "current" : ""}>
              <i>3</i>Confirm
            </span>
          </div>
          <div className="scan-workspace">
            <div
              className={`drop-zone ${preview ? "has-image" : ""}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                pick(e.dataTransfer.files[0]);
              }}
            >
              {preview ? (
                <>
                  <img src={preview} alt="Medicine label preview" />
                  <div className="scan-frame">
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                  <button
                    className="change-image"
                    onClick={() => input.current?.click()}
                  >
                    <FileImage size={16} />
                    Change image
                  </button>
                </>
              ) : (
                <>
                  <div className="camera-orb">
                    <Camera size={30} />
                  </div>
                  <h3>Photograph the front label</h3>
                  <p>
                    Keep the name, strength and manufacturer sharp and well lit.
                  </p>
                  <button
                    className="primary"
                    onClick={() => input.current?.click()}
                  >
                    <Upload size={17} />
                    Choose or take photo
                  </button>
                  <small>JPG or PNG · maximum 12 MB</small>
                </>
              )}
              <input
                ref={input}
                hidden
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => pick(e.target.files?.[0])}
              />
            </div>
            <div className="scan-result">
              {!result ? (
                <div className="scan-empty">
                  <ScanLine size={36} />
                  <h3>
                    {file
                      ? "Ready to read the label"
                      : "Extracted details appear here"}
                  </h3>
                  <p>
                    {file
                      ? "Two enhanced OCR passes will read brand, composition, strength, form, manufacturer, HSN, schedule and validated barcode."
                      : "Upload a label to reduce typing and avoid transcription mistakes."}
                  </p>
                  {file && !status && (
                    <button className="scan-action" onClick={scan}>
                      <Sparkles size={17} />
                      Read label with enhanced OCR
                    </button>
                  )}
                  {status && (
                    <div className="ocr-progress">
                      <div>
                        <span style={{ width: `${progress}%` }} />
                      </div>
                      <b>{progress}%</b>
                      <small>{status}</small>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div
                    className={`confidence ${result.confidence < 65 ? "low-confidence" : ""}`}
                  >
                    <CheckCircle2 />
                    <div>
                      <b>
                        {result.confidence >= 65
                          ? "Label read successfully"
                          : "Label needs careful review"}
                      </b>
                      <span>
                        {result.confidence}% combined OCR confidence · verify
                        before saving
                      </span>
                    </div>
                  </div>
                  {result.warnings.length > 0 && (
                    <div className="ocr-warnings">
                      {result.warnings.map((warning) => (
                        <span key={warning}>{warning}</span>
                      ))}
                    </div>
                  )}
                  <div className="extracted-grid">
                    {Object.entries(result.fields)
                      .filter(
                        ([key, value]) =>
                          key !== "description" &&
                          typeof value !== "boolean" &&
                          value,
                      )
                      .map(([key, value]) => (
                        <div key={key}>
                          <span>
                            {key.replace(/([A-Z])/g, " $1")} ·{" "}
                            {result.fieldConfidence[key] ?? result.confidence}%
                          </span>
                          <b>{String(value)}</b>
                        </div>
                      ))}
                  </div>
                  <details>
                    <summary>View raw OCR text</summary>
                    <pre>{result.text}</pre>
                  </details>
                </>
              )}
            </div>
          </div>
          {error && <div className="form-error">{error}</div>}
          <div className="privacy-note">
            <ShieldCheck size={17} />
            <span>
              <b>Privacy-first scanning</b> The image is processed in this
              browser and is not saved to the pharmacy database.
            </span>
          </div>
        </div>
        <div className="scanner-actions">
          <button className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary"
            disabled={!result}
            onClick={() => result && onUse(result.fields)}
          >
            <CheckCircle2 size={17} />
            Use extracted details
          </button>
        </div>
      </div>
    </div>
  );
}
