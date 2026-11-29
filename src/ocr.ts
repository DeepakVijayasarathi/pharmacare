import type { MedicineInput } from "./types";

const dosageForms: Record<string, string> = {
  tab: "Tablet",
  tablet: "Tablet",
  cap: "Capsule",
  capsule: "Capsule",
  syrup: "Syrup",
  suspension: "Suspension",
  injection: "Injection",
  inj: "Injection",
  cream: "Cream",
  ointment: "Ointment",
  drops: "Drops",
  drop: "Drops",
  gel: "Gel",
  inhaler: "Inhaler",
  powder: "Powder",
  lotion: "Lotion",
  solution: "Solution",
  sachet: "Sachet",
};
const ignoredLines =
  /^(batch|b\.?\s*(?:no|n0)|mfg|mfd|exp|expiry|mrp|rs\.?|₹|schedule|warning|dosage|composition|store|keep|marketed|manufactured|maximum retail|inclusive of|lic\.?\s*no)/i;
const companySuffix = /\b(?:pvt\.?|private)\s*(?:ltd\.?|limited)\b/gi;

function clean(value: string) {
  return value
    .replace(/[|]/g, "I")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .replace(/^[\s:;,.\-]+|[\s:;,.\-]+$/g, "")
    .trim();
}
function titleCase(value: string) {
  return value
    .toLowerCase()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}
function validEan(value: string) {
  if (!/^\d{8}$|^\d{12,14}$/.test(value)) return false;
  const digits = [...value].map(Number);
  const check = digits.pop()!;
  const sum = digits
    .reverse()
    .reduce(
      (total, digit, index) => total + digit * (index % 2 === 0 ? 3 : 1),
      0,
    );
  return (10 - (sum % 10)) % 10 === check;
}

export type OcrResult = {
  text: string;
  confidence: number;
  fields: Partial<MedicineInput>;
  warnings: string[];
  fieldConfidence: Record<string, number>;
};

export function parseMedicineLabel(text: string): Partial<MedicineInput> {
  const normalized = text
    .replace(/\r/g, "")
    .replace(/[|]/g, "I")
    .replace(/([^\n])\s{3,}/g, "$1\n")
    .trim();
  const lines = normalized
    .split("\n")
    .map(clean)
    .filter((line) => line.length >= 2 && line.length <= 160);
  const flattened = lines.join(" ");
  const strengthMatch = flattened.match(
    /\b(\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|g|ml|mL|iu|i\.u\.|units?|%\s*(?:w\/?v|w\/?w|v\/?v)?))\b/i,
  );
  const strength = strengthMatch?.[1]
    .replace(",", ".")
    .replace(/µg/i, "mcg")
    .replace(/i\.?u\.?/i, "IU")
    .replace(/\s+/g, " ");
  const dosageKey = Object.keys(dosageForms).find((form) =>
    new RegExp(`\\b${form}s?\\b`, "i").test(flattened),
  );
  const manufacturerLine = lines.find((line) =>
    /(?:mfg|mfd|manufactured|marketed|packed)\s*(?:by|for)?\s*[:.\-]?/i.test(
      line,
    ),
  );
  const manufacturer =
    manufacturerLine &&
    clean(
      manufacturerLine.replace(
        /^.*?(?:mfg|mfd|manufactured|marketed|packed)\s*(?:by|for)?\s*[:.\-]?\s*/i,
        "",
      ),
    ).replace(companySuffix, "Pvt Ltd");
  const compositionIndex = lines.findIndex((line) =>
    /(?:composition|contains|each\s+(?:film\s*coated\s*)?(?:tablet|capsule|5\s?ml)|generic\s+name)/i.test(
      line,
    ),
  );
  const genericRaw =
    compositionIndex >= 0
      ? clean(
          lines
            .slice(
              compositionIndex,
              Math.min(lines.length, compositionIndex + 2),
            )
            .join(" ")
            .replace(
              /^.*?(?:composition|contains|generic\s+name)\s*[:.\-]?\s*/i,
              "",
            ),
        )
      : "";
  const genericName = genericRaw
    .replace(/\b(?:colour|excipients?|q\.?s\.?).*$/i, "")
    .slice(0, 140)
    .trim();
  const branded = lines.filter(
    (line) =>
      !ignoredLines.test(line) &&
      /[a-z]{3}/i.test(line) &&
      !/(?:contains|composition|manufactured|marketed|packed|address|india|tablets? ip|capsules? ip)/i.test(
        line,
      ),
  );
  const candidate = branded.sort((a, b) => {
    const score = (line: string) =>
      (/^[A-Z\d®™+\-\s]+$/.test(line) ? 5 : 0) +
      (line.length <= 35 ? 3 : 0) +
      (/\d/.test(line) ? 1 : 0);
    return score(b) - score(a);
  })[0];
  const name =
    candidate &&
    clean(
      candidate.replace(
        /\b(?:film\s*coated\s*)?(?:tablets?|capsules?|syrup|injection|cream|ointment|drops?|suspension|gel)\b.*$/i,
        "",
      ),
    );
  const numericCodes = flattened.match(/\b\d{8,14}\b/g) ?? [];
  const barcode = numericCodes.find(validEan);
  const hsnCode = flattened.match(
    /\bHSN(?:\s*CODE)?\s*[:.\-]?\s*(\d{4,8})\b/i,
  )?.[1];
  const scheduleMatch = flattened
    .match(/schedule\s*(H1|H|X)\b/i)?.[1]
    ?.toUpperCase() as "H" | "H1" | "X" | undefined;

  return {
    ...(name ? { name: titleCase(name.replace(/[®™]/g, "")) } : {}),
    ...(genericName ? { genericName } : {}),
    ...(strength ? { strength } : {}),
    ...(dosageKey ? { dosageForm: dosageForms[dosageKey] } : {}),
    ...(manufacturer ? { manufacturer } : {}),
    ...(barcode ? { barcode } : {}),
    ...(hsnCode ? { hsnCode } : {}),
    ...(scheduleMatch ? { drugSchedule: scheduleMatch } : {}),
    prescriptionRequired:
      Boolean(scheduleMatch) ||
      /prescription\s+(?:drug|only)|\bRx\s*only\b/i.test(flattened),
    description: `OCR source text:\n${normalized.slice(0, 900)}`,
  };
}

async function preprocess(file: File, threshold = false): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const maxDimension = 2400;
  const largestSide = Math.max(bitmap.width, bitmap.height);
  // Upscale small labels for OCR, but downscale modern high-resolution camera
  // photos to avoid allocating hundreds of megabytes in the browser.
  const scale = Math.min(2.5, maxDimension / largestSide);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("IMAGE_PROCESSING_FAILED");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const values: number[] = [];
  for (let i = 0; i < image.data.length; i += 4) {
    const gray =
      0.299 * image.data[i] +
      0.587 * image.data[i + 1] +
      0.114 * image.data[i + 2];
    values.push(gray);
  }
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  for (let pixel = 0, i = 0; i < image.data.length; i += 4, pixel++) {
    let value = (values[pixel] - average) * 1.55 + 150;
    value = threshold
      ? value > 145
        ? 255
        : 0
      : Math.max(0, Math.min(255, value));
    image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
  }
  context.putImageData(image, 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("IMAGE_PROCESSING_FAILED")),
      "image/png",
    ),
  );
}

export async function recognizeMedicineLabel(
  file: File,
  onProgress: (progress: number, status: string) => void,
): Promise<OcrResult> {
  const { createWorker, PSM } = await import("tesseract.js");
  let progressBase = 0;
  let progressSpan = 5;
  const worker = await createWorker("eng", 1, {
    logger: (message) =>
      message.status &&
      onProgress(
        Math.round(progressBase + (message.progress ?? 0) * progressSpan),
        message.status,
      ),
  });
  try {
    onProgress(5, "Enhancing image");
    const enhanced = await preprocess(file);
    const highContrast = await preprocess(file, true);
    progressBase = 10;
    progressSpan = 40;
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
      preserve_interword_spaces: "1",
    });
    const first = await worker.recognize(enhanced);
    onProgress(55, "Reading fine print");
    progressBase = 55;
    progressSpan = 44;
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      preserve_interword_spaces: "1",
    });
    const second = await worker.recognize(highContrast);
    const primary =
      first.data.confidence >= second.data.confidence ? first : second;
    const other = primary === first ? second : first;
    const text =
      `${primary.data.text.trim()}\n${other.data.text.trim()}`.trim();
    const fields = parseMedicineLabel(text);
    const confidence = Math.round(
      primary.data.confidence * 0.7 + other.data.confidence * 0.3,
    );
    const important = ["name", "strength", "manufacturer"];
    const warnings = important
      .filter((field) => !fields[field as keyof MedicineInput])
      .map(
        (field) => `${field.replace(/([A-Z])/g, " $1")} was not read reliably`,
      );
    if (confidence < 65)
      warnings.unshift("Low image confidence — verify every extracted field");
    const fieldConfidence = Object.fromEntries(
      Object.entries(fields)
        .filter(([, value]) => value)
        .map(([key]) => [
          key,
          Math.max(
            35,
            Math.min(
              99,
              confidence + (key === "barcode" || key === "hsnCode" ? 6 : 0),
            ),
          ),
        ]),
    );
    onProgress(100, "Complete");
    return { text, confidence, fields, warnings, fieldConfidence };
  } finally {
    await worker.terminate();
  }
}
