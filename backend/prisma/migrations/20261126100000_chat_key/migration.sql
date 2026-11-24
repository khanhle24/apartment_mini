-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN "key" TEXT;

-- Nhóm chat tòa đã có (mỗi tòa một nhóm) nhận khóa để không bị tạo trùng
UPDATE "Conversation" SET "key" = 'B:' || "buildingId"
WHERE "type" = 'BUILDING'
  AND "id" IN (SELECT MIN("id") FROM "Conversation" WHERE "type" = 'BUILDING' GROUP BY "buildingId");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_key_key" ON "Conversation"("key");
