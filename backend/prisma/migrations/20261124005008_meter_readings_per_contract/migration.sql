-- Chưa có chỉ số điện nước nào ở mọi môi trường tại thời điểm thêm các cột bắt buộc này.
-- DropIndex
DROP INDEX "MeterReading_roomId_period_key";

-- AlterTable
ALTER TABLE "MeterReading" ADD COLUMN     "contractId" INTEGER NOT NULL,
ADD COLUMN     "electricUsed" INTEGER NOT NULL,
ADD COLUMN     "replacement" JSONB,
ADD COLUMN     "waterUsed" INTEGER NOT NULL;

-- CreateIndex
CREATE INDEX "MeterReading_roomId_period_contractId_idx" ON "MeterReading"("roomId", "period", "contractId");

-- CreateIndex
CREATE UNIQUE INDEX "MeterReading_contractId_period_key" ON "MeterReading"("contractId", "period");

-- AddForeignKey
ALTER TABLE "MeterReading" ADD CONSTRAINT "MeterReading_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

