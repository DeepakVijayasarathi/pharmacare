import { describe, expect, it } from "vitest";
import { parseMedicineLabel } from "./ocr";

describe("medicine label OCR parser", () => {
  it("extracts common medicine package fields", () => {
    const fields = parseMedicineLabel(
      `DOLO 650\nParacetamol Tablets IP 650 mg\nManufactured by: Micro Labs Pvt. Ltd.\nSchedule H Prescription Drug`,
    );
    expect(fields.name).toBe("Dolo 650");
    expect(fields.strength).toBe("650 mg");
    expect(fields.dosageForm).toBe("Tablet");
    expect(fields.manufacturer).toContain("Micro Labs");
    expect(fields.prescriptionRequired).toBe(true);
  });

  it("extracts a long numeric barcode", () => {
    expect(parseMedicineLabel("Cetirizine 10 mg\n8901234567890").barcode).toBe(
      "8901234567890",
    );
  });

  it("rejects a barcode with an invalid EAN check digit", () => {
    expect(
      parseMedicineLabel("Cetirizine 10 mg\n8901234567894").barcode,
    ).toBeUndefined();
  });

  it("extracts Indian HSN and Schedule H1 classification", () => {
    const fields = parseMedicineLabel(
      "AZITHRAL 500\nAzithromycin Tablets IP 500 mg\nHSN Code: 3004\nSCHEDULE H1 PRESCRIPTION DRUG",
    );
    expect(fields.name).toBe("Azithral 500");
    expect(fields.hsnCode).toBe("3004");
    expect(fields.drugSchedule).toBe("H1");
    expect(fields.prescriptionRequired).toBe(true);
  });

  it("normalizes microgram and company suffix text", () => {
    const fields = parseMedicineLabel(
      "THYROX 50\nEach tablet contains Levothyroxine Sodium IP 50 µg\nManufactured by Abbott India Private Limited",
    );
    expect(fields.strength).toBe("50 mcg");
    expect(fields.dosageForm).toBe("Tablet");
    expect(fields.manufacturer).toContain("Abbott India Pvt Ltd");
  });
});
