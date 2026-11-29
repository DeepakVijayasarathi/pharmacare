-- CreateEnum
CREATE TYPE "DrugSchedule" AS ENUM ('OTC', 'H', 'H1', 'X');

-- AlterTable
ALTER TABLE "Medicine" ADD COLUMN     "drugSchedule" "DrugSchedule" NOT NULL DEFAULT 'OTC',
ADD COLUMN     "hsnCode" TEXT,
ADD COLUMN     "unit" TEXT NOT NULL DEFAULT 'STRIP';

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "customerAddress" TEXT,
ADD COLUMN     "customerGstin" TEXT,
ADD COLUMN     "placeOfSupply" TEXT;

-- CreateTable
CREATE TABLE "PrescriptionRecord" (
    "id" UUID NOT NULL,
    "saleId" UUID NOT NULL,
    "patientName" TEXT NOT NULL,
    "patientAddress" TEXT NOT NULL,
    "prescriberName" TEXT NOT NULL,
    "prescriberAddress" TEXT NOT NULL,
    "prescriptionNumber" TEXT,
    "retainUntil" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrescriptionRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopProfile" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "phone" TEXT,
    "state" TEXT NOT NULL,
    "stateCode" TEXT NOT NULL,
    "gstin" TEXT,
    "drugLicense20" TEXT,
    "drugLicense21" TEXT,
    "registeredPharmacist" TEXT NOT NULL,
    "pharmacistRegistration" TEXT NOT NULL,
    "invoicePrefix" TEXT NOT NULL DEFAULT 'INV',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceCounter" (
    "financialYear" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "InvoiceCounter_pkey" PRIMARY KEY ("financialYear")
);

-- CreateIndex
CREATE UNIQUE INDEX "PrescriptionRecord_saleId_key" ON "PrescriptionRecord"("saleId");

-- CreateIndex
CREATE INDEX "PrescriptionRecord_retainUntil_idx" ON "PrescriptionRecord"("retainUntil");

-- AddForeignKey
ALTER TABLE "PrescriptionRecord" ADD CONSTRAINT "PrescriptionRecord_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
