-- Giao dịch vào sai tài khoản nhận: đánh dấu riêng để chặn quản lý gán tay vào hóa đơn
ALTER TABLE "BankTransaction" ADD COLUMN "wrongAccount" BOOLEAN NOT NULL DEFAULT false;

UPDATE "BankTransaction" SET "wrongAccount" = true
WHERE "status" = 'UNMATCHED' AND "reason" LIKE 'Số tài khoản nhận không khớp%';
