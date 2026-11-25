# Triển khai Chung Cư Mini lên VPS

Hướng dẫn từng bước đưa hệ thống lên một VPS để chạy thử ở tòa thật (bước MVP trong [ROADMAP.md](ROADMAP.md)).
Mọi thứ chạy bằng Docker Compose trên **một VPS**: Caddy (HTTPS tự động) → API (Node) → PostgreSQL.
Chỉ Caddy mở cổng 80/443 ra internet; DB và API nằm trong mạng nội bộ của Docker.

## 0. Cần chuẩn bị

| Thứ | Ghi chú |
|---|---|
| VPS | Ubuntu 22.04/24.04, 2GB RAM, ổ 40GB trở lên, có quyền `sudo`. Mở cổng 22, 80, 443. |
| Tên miền trỏ về IP VPS | Chạy thử: tên miền con miễn phí của [DuckDNS](https://www.duckdns.org) (vd `chungcu-demo.duckdns.org`). Sau này mua tên miền thật thì chỉ cần đổi `DOMAIN`. Bắt buộc phải có vì Web Push và cài app (PWA) chỉ chạy trên HTTPS. |
| Dữ liệu thật | Danh sách phòng, người thuê, đơn giá. Điền vào tệp Excel mẫu ở trang **Nhập từ Excel** trong app. |
| (Sau) SMTP | Brevo miễn phí cho email đặt lại mật khẩu. Chưa có thì quản lý đặt lại mật khẩu trong app. |
| (Sau) Nơi sao lưu ngoài VPS | Backblaze B2 hoặc Cloudflare R2, dùng qua `rclone`. |

## 1. Cài Docker trên VPS (một lần)

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install ca-certificates curl git unattended-upgrades
# Docker chính chủ
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # đăng xuất rồi đăng nhập lại để có hiệu lực
# Tự cài bản vá bảo mật của Ubuntu
sudo dpkg-reconfigure -plow unattended-upgrades
# Tường lửa: chỉ SSH, HTTP, HTTPS
sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw --force enable
```

Lưu ý: Docker tự mở cổng của container qua iptables, vượt qua `ufw`. Vì vậy `docker-compose.yml` cố ý **không** mở cổng của DB và API; đừng thêm `ports:` cho hai dịch vụ này.

## 2. Lấy mã nguồn và cấu hình

```bash
sudo mkdir -p /opt/chungcu && sudo chown $USER /opt/chungcu
git clone https://github.com/<tài-khoản>/<repo>.git /opt/chungcu
cd /opt/chungcu/deploy
cp .env.example .env
chmod 600 .env
./gen-secrets.sh            # in ra POSTGRES_PASSWORD, JWT_*, VAPID_*: dán vào .env
nano .env                   # điền DOMAIN, VAPID_SUBJECT (mailto:email của bạn), SMTP nếu có
```

`.env` chứa khóa bí mật: không commit, không gửi qua chat. Chỉ chạy `gen-secrets.sh` một lần lúc cài; đổi `JWT_*` sau này sẽ đăng xuất mọi người.

## 3. Chạy lần đầu

```bash
cd /opt/chungcu/deploy
./deploy.sh                 # build, khởi động, API tự áp migration, chờ https://<DOMAIN>/api/health
```

Caddy tự xin chứng chỉ Let's Encrypt (cần DNS đã trỏ đúng IP và cổng 80/443 mở).

Tạo tài khoản admin đầu tiên (**không** chạy `db:seed` trên production: seed tạo tài khoản mẫu dùng chung mật khẩu):

```bash
docker compose exec api node scripts/create-admin.js --phone 09xxxxxxxx --name "Họ tên"
```

Lệnh in mật khẩu tạm một lần. Đăng nhập, đồng ý quyền riêng tư, đổi mật khẩu, rồi trong app:

1. **Tòa nhà** → thêm tòa (tên, địa chỉ, hạn thanh toán ngày 15, giờ lấy xe 04:00–09:00).
2. **Tài khoản quản lý** → tạo tài khoản cho chủ nhà / quản lý, gán tòa.
3. Quản lý đăng nhập → **Bảng giá** → nhập đơn giá thật → **Nhập từ Excel** → tải mẫu, điền phòng + người thuê, nhập. Danh sách mật khẩu tạm của người thuê hiện một lần: phát cho từng người rồi xóa tệp.

## 4. Sao lưu hằng đêm

```bash
sudo mkdir -p /var/backups/chungcu && sudo chown $USER /var/backups/chungcu
crontab -e
# Thêm dòng (2:30 sáng mỗi ngày):
30 2 * * * /opt/chungcu/deploy/backup.sh >> /var/log/chungcu-backup.log 2>&1
```

`backup.sh` tạo `db-<thời gian>.dump` (database) và `uploads-<thời gian>.tar.gz` (ảnh, video), giữ `BACKUP_KEEP_DAYS` ngày (mặc định 30).

**Đẩy ra ngoài VPS** (nên làm: VPS hỏng vẫn còn dữ liệu):

```bash
sudo apt -y install rclone
rclone config    # tạo remote B2/R2, rồi tạo thêm remote kiểu "crypt" bọc lên nó để mã hóa (vd tên b2crypt)
# Trong deploy/.env: BACKUP_REMOTE=b2crypt:chungcu
```

**Mỗi tháng thử khôi phục** (không đụng DB đang chạy):

```bash
cd /opt/chungcu/deploy
./restore.sh verify /var/backups/chungcu/db-<thời gian>.dump
```

## 5. Cập nhật phiên bản mới

```bash
cd /opt/chungcu/deploy && ./deploy.sh
```

`deploy.sh` sao lưu → `git pull` → build → khởi động lại (API tự áp migration) → kiểm tra sức khỏe. Lỗi thì in lệnh quay lại phiên bản cũ. Chạy vào giờ vắng (sau 22:00), tránh giờ chốt xe 21:30.

Trước khi cập nhật: CI trên GitHub phải xanh (lint, test, build, Playwright, build Docker).

## 6. Khôi phục khi có sự cố

**Database:**

```bash
cd /opt/chungcu/deploy
./restore.sh /var/backups/chungcu/db-<thời gian>.dump   # khôi phục vào DB MỚI, in lệnh để chuyển sang
```

**Ảnh / video:**

```bash
docker compose stop api
docker run --rm -v chungcu_uploads:/data/storage -v /var/backups/chungcu:/backup alpine \
  sh -c 'rm -rf /data/storage/* && tar -C /data -xzf /backup/uploads-<thời gian>.tar.gz'
docker compose start api
```

## 7. Theo dõi

| Việc | Lệnh / công cụ |
|---|---|
| Trạng thái container | `docker compose ps` |
| Log API (JSON) | `docker compose logs -f --tail=200 api` |
| Log Caddy | `docker compose logs -f web` |
| Báo khi web sập | [UptimeRobot](https://uptimerobot.com) (miễn phí) kiểm tra `https://<DOMAIN>/api/health` mỗi 5 phút |
| Dung lượng ổ đĩa | `df -h` và `docker system df` |
| Sao lưu đêm qua | `tail /var/log/chungcu-backup.log` |

## 8. Thử bản production trên máy (không cần VPS)

Cần Docker Desktop. Trong `deploy/`: `cp .env.example .env`, điền khóa từ `npm run secrets:gen -w backend`, giữ `DOMAIN=localhost`, rồi `docker compose up -d --build`. Mở `https://localhost` (trình duyệt cảnh báo chứng chỉ tự ký: bỏ qua). Xong thì `docker compose down -v` để xóa dữ liệu thử.

## Bảo mật khi vận hành

- Đăng nhập SSH bằng khóa, tắt đăng nhập bằng mật khẩu (`PasswordAuthentication no` trong `/etc/ssh/sshd_config`).
- `deploy/.env` quyền 600; không ai ngoài quản trị VPS đọc được.
- Không mở cổng PostgreSQL ra ngoài. Cần xem DB thì `docker compose exec db psql -U chungcu`.
- Ảnh trong app chỉ tải được qua đường dẫn có chữ ký ngắn hạn; không cấu hình Caddy phục vụ thẳng thư mục tải lên.
- Lộ dữ liệu / nghi bị xâm nhập: xem [SECURITY.md](SECURITY.md) mục 10 (đổi `JWT_*` để đăng xuất mọi người, khóa tài khoản liên quan).
