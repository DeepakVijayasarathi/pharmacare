export type TaxLine = { amount: number; taxRate: number };

export function calculateInvoice(lines: TaxLine[], discount: number) {
  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
  if (discount < 0 || discount > subtotal) throw new Error("INVALID_DISCOUNT");
  const taxableRatio = subtotal > 0 ? (subtotal - discount) / subtotal : 0;
  const tax = lines.reduce(
    (sum, line) => sum + (line.amount * taxableRatio * line.taxRate) / 100,
    0,
  );
  return {
    subtotal,
    discount,
    taxableValue: subtotal - discount,
    tax,
    total: subtotal - discount + tax,
    taxableRatio,
  };
}

export function calculateRefund(
  unitPrice: number,
  quantity: number,
  taxRate: number,
  originalSubtotal: number,
  originalDiscount: number,
) {
  const gross = unitPrice * quantity;
  const discountRatio =
    originalSubtotal > 0 ? Math.min(1, originalDiscount / originalSubtotal) : 0;
  const amount = gross * (1 - discountRatio);
  const tax = (amount * taxRate) / 100;
  return { gross, amount, tax, total: amount + tax };
}
