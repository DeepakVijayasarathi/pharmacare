-- Defence-in-depth constraints for stock, tax and financial integrity.
ALTER TABLE "MedicineBatch"
  ADD CONSTRAINT "MedicineBatch_quantity_nonnegative" CHECK ("quantity" >= 0),
  ADD CONSTRAINT "MedicineBatch_purchasePrice_nonnegative" CHECK ("purchasePrice" >= 0),
  ADD CONSTRAINT "MedicineBatch_sellingPrice_nonnegative" CHECK ("sellingPrice" >= 0);

ALTER TABLE "Medicine"
  ADD CONSTRAINT "Medicine_lowStockLevel_nonnegative" CHECK ("lowStockLevel" >= 0),
  ADD CONSTRAINT "Medicine_taxRate_valid" CHECK ("taxRate" >= 0 AND "taxRate" <= 100);

ALTER TABLE "Sale"
  ADD CONSTRAINT "Sale_amounts_nonnegative" CHECK ("subtotal" >= 0 AND "discount" >= 0 AND "tax" >= 0 AND "cgst" >= 0 AND "sgst" >= 0 AND "igst" >= 0 AND "total" >= 0),
  ADD CONSTRAINT "Sale_discount_valid" CHECK ("discount" <= "subtotal");

ALTER TABLE "SaleItem"
  ADD CONSTRAINT "SaleItem_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "SaleItem_amounts_nonnegative" CHECK ("unitPrice" >= 0 AND "purchaseCost" >= 0 AND "total" >= 0),
  ADD CONSTRAINT "SaleItem_taxRate_valid" CHECK ("taxRate" >= 0 AND "taxRate" <= 100);

ALTER TABLE "Purchase"
  ADD CONSTRAINT "Purchase_amounts_nonnegative" CHECK ("subtotal" >= 0 AND "tax" >= 0 AND "total" >= 0);

ALTER TABLE "PurchaseItem"
  ADD CONSTRAINT "PurchaseItem_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "PurchaseItem_amounts_nonnegative" CHECK ("unitCost" >= 0 AND "total" >= 0);

ALTER TABLE "SaleReturn"
  ADD CONSTRAINT "SaleReturn_amounts_nonnegative" CHECK ("subtotal" >= 0 AND "tax" >= 0 AND "total" >= 0);

ALTER TABLE "SaleReturnItem"
  ADD CONSTRAINT "SaleReturnItem_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "SaleReturnItem_amount_nonnegative" CHECK ("amount" >= 0);

ALTER TABLE "StockMovement"
  ADD CONSTRAINT "StockMovement_quantity_nonzero" CHECK ("quantity" <> 0),
  ADD CONSTRAINT "StockMovement_balance_nonnegative" CHECK ("balanceAfter" >= 0);
