-- CreateEnum
CREATE TYPE "BankTxnStatus" AS ENUM ('MATCHED', 'UNMATCHED', 'DISMISSED');

-- CreateTable
CREATE TABLE "BankWebhook" (
    "buildingId" INTEGER NOT NULL,
    "keyHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "BankWebhook_pkey" PRIMARY KEY ("buildingId")
);

-- CreateTable
CREATE TABLE "BankTransaction" (
    "id" SERIAL NOT NULL,
    "buildingId" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "referenceCode" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "status" "BankTxnStatus" NOT NULL,
    "reason" TEXT,
    "invoiceId" INTEGER,
    "paymentId" INTEGER,
    "handledById" INTEGER,
    "handledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BankWebhook_keyHash_key" ON "BankWebhook"("keyHash");

-- CreateIndex
CREATE UNIQUE INDEX "BankTransaction_paymentId_key" ON "BankTransaction"("paymentId");

-- CreateIndex
CREATE INDEX "BankTransaction_buildingId_status_id_idx" ON "BankTransaction"("buildingId", "status", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BankTransaction_buildingId_provider_externalId_key" ON "BankTransaction"("buildingId", "provider", "externalId");

-- AddForeignKey
ALTER TABLE "BankWebhook" ADD CONSTRAINT "BankWebhook_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_buildingId_fkey" FOREIGN KEY ("buildingId") REFERENCES "Building"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Giao dịch ngân hàng luôn là số tiền dương
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_amount_positive" CHECK ("amount" > 0);
