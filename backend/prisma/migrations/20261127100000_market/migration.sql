-- Ảnh bài đăng dùng chung kho tệp MediaFile (lưu trên ổ đĩa), bỏ bảng ListingImage cũ (chưa dùng)
DROP TABLE "ListingImage";

-- AlterTable
ALTER TABLE "MediaFile" ADD COLUMN "listingId" INTEGER;
ALTER TABLE "Message" ADD COLUMN "listingId" INTEGER;

-- CreateIndex
CREATE INDEX "MediaFile_listingId_idx" ON "MediaFile"("listingId");

-- AddForeignKey
ALTER TABLE "MediaFile" ADD CONSTRAINT "MediaFile_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Message" ADD CONSTRAINT "Message_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Mỗi người chỉ có một lượt đặt giữ đang hiệu lực cho một bài (Prisma không biểu diễn được index một phần)
CREATE UNIQUE INDEX "Reservation_one_active_per_buyer" ON "Reservation"("listingId", "buyerId") WHERE "status" IN ('PENDING', 'CONFIRMED');

-- Lượt đặt giữ phải có số lượng dương (giá / số lượng bài đăng đã có ràng buộc không âm từ trước)
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_quantity_positive" CHECK ("quantity" > 0);
