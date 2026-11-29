import { describe, expect, it } from "vitest";
import { calculateInvoice, calculateRefund } from "./finance.js";

describe("invoice financial calculations", () => {
  it("applies invoice discount before GST", () => {
    const result = calculateInvoice(
      [
        { amount: 100, taxRate: 5 },
        { amount: 100, taxRate: 12 },
      ],
      20,
    );
    expect(result.taxableValue).toBe(180);
    expect(result.tax).toBeCloseTo(15.3);
    expect(result.total).toBeCloseTo(195.3);
  });

  it("rejects a discount greater than the taxable subtotal", () => {
    expect(() => calculateInvoice([{ amount: 100, taxRate: 5 }], 101)).toThrow(
      "INVALID_DISCOUNT",
    );
  });

  it("uses the same discount and GST basis for a credit note", () => {
    const refund = calculateRefund(100, 1, 5, 200, 20);
    expect(refund.amount).toBe(90);
    expect(refund.tax).toBe(4.5);
    expect(refund.total).toBe(94.5);
  });
});
