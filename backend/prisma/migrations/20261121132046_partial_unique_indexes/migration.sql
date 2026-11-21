-- Ràng buộc mà Prisma schema không biểu diễn được (partial unique index).

-- Mỗi phòng tối đa một hợp đồng đang hiệu lực.
CREATE UNIQUE INDEX "Contract_one_active_per_room"
  ON "Contract" ("roomId") WHERE "status" = 'ACTIVE';

-- Mỗi hợp đồng / kỳ tối đa một hóa đơn chưa hủy.
CREATE UNIQUE INDEX "Invoice_one_live_per_contract_period"
  ON "Invoice" ("contractId", "period") WHERE "status" <> 'CANCELLED';

-- Một biển số chỉ thuộc một xe đang chờ duyệt hoặc đã duyệt.
CREATE UNIQUE INDEX "Vehicle_plate_active"
  ON "Vehicle" ("plate") WHERE "status" IN ('PENDING', 'APPROVED');

-- Mỗi người chỉ có một lượt ở chưa kết thúc tại một thời điểm.
CREATE UNIQUE INDEX "ContractMember_one_open_per_user"
  ON "ContractMember" ("userId") WHERE "status" <> 'LEFT';

-- Ràng buộc giá trị cơ bản.
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_rating_range" CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5);
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_price_nonneg" CHECK ("price" >= 0 AND "quantity" >= 0);
ALTER TABLE "MeterReading" ADD CONSTRAINT "MeterReading_nonneg" CHECK ("electricOld" >= 0 AND "electricNew" >= 0 AND "waterOld" >= 0 AND "waterNew" >= 0);
