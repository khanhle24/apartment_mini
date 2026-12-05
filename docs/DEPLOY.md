# Triển khai Chung Cư Mini lên VPS

Hướng dẫn từng bước đưa hệ thống lên một VPS để chạy thử ở tòa thật (bước MVP trong [ROADMAP.md](ROADMAP.md)).
Mọi thứ chạy bằng Docker Compose trên **một VPS**: Caddy (HTTPS tự động) → API (Node) → PostgreSQL.
Chỉ Caddy mở cổng 80/443 ra internet; DB và API nằm trong mạng nội bộ của Docker.

Mẹo chung: khi chạy lệnh trên VPS, **dán từng khối lệnh một**. Nếu một lệnh hỏi `yes/no` hay mật khẩu mà bạn đã dán sẵn các dòng sau, các dòng đó bị coi là câu trả lời và lệnh hỏng.

## 0. Cần chuẩn bị

| Thứ | Ghi chú |
|---|---|
| VPS | Loại **KVM**, **Ubuntu 22.04 hoặc 24.04** (không dùng 18.04/20.04: hết hỗ trợ), 2GB RAM, ổ 20GB trở lên, IP công khai. Gói tính theo giờ cũng được (vd CloudFly 1 CPU / 2GB / 20GB). |
| Khóa SSH trên máy bạn | Tạo một lần trên Windows (xem bên dưới). Dán khóa **công khai** vào ô SSH Key khi tạo VPS (nếu nhà cung cấp có). |
| Tên miền trỏ về IP VPS | Chạy thử: tên miền con miễn phí của [DuckDNS](https://www.duckdns.org) (vd `chungcu-demo.duckdns.org`). Sau này mua tên miền thật thì chỉ cần đổi `DOMAIN`. Bắt buộc phải có vì Web Push và cài app (PWA) chỉ chạy trên HTTPS. |
| Dữ liệu | Danh sách phòng, người thuê, đơn giá. Điền vào tệp Excel mẫu ở trang **Nhập từ Excel** trong app. Bản demo: dùng `docs/mau-nhap-excel-demo.xlsx` (dữ liệu giả). |
| (Sau) SMTP | Brevo miễn phí cho email đặt lại mật khẩu. Chưa có thì quản lý đặt lại mật khẩu trong app. |
| (Sau) Nơi sao lưu ngoài VPS | Backblaze B2 hoặc Cloudflare R2, dùng qua `rclone`. |

**Tạo khóa SSH (PowerShell trên Windows):**

```powershell
ssh-keygen -t ed25519 -f $env:USERPROFILE\.ssh\chungcu_vps
Get-Content $env:USERPROFILE\.ssh\chungcu_vps.pub | Set-Clipboard   # chép khóa CÔNG KHAI để dán vào trang VPS
```

Khi `ssh-keygen` hỏi *passphrase*, đặt một câu dễ nhớ và **ghi lại ngay**: mỗi lần đăng nhập VPS sẽ hỏi câu này (không phải mật khẩu VPS). Quên thì không khôi phục được, phải tạo khóa mới.
Chỉ đưa tệp `.pub` cho người khác hay dán lên trang web; tệp `chungcu_vps` (không đuôi) là khóa bí mật.

## 1. Chuẩn bị VPS (một lệnh)

`deploy/setup-vps.sh` làm hết phần hệ điều hành, chạy lại nhiều lần vẫn an toàn:
cập nhật hệ thống (giữ nguyên tệp cấu hình nhà cung cấp đã chỉnh) → tự cài bản vá bảo mật hằng ngày → tài khoản `chungcu` (chỉ đăng nhập bằng khóa, `sudo` không hỏi mật khẩu) → swap 2GB → tường lửa `ufw` chỉ mở 22/80/443 → **tắt đăng nhập root và đăng nhập bằng mật khẩu qua SSH** → Docker (giới hạn log mỗi container 30MB) → thư mục `/opt/chungcu`, `/var/backups/chungcu`.

Từ thư mục dự án trên Windows (thay `<IP>`):

```powershell
ssh-keygen -R <IP>    # chỉ cần nếu máy này từng được cài lại: xóa dấu vân tay cũ
scp -i $env:USERPROFILE\.ssh\chungcu_vps deploy\setup-vps.sh $env:USERPROFILE\.ssh\chungcu_vps.pub root@<IP>:
ssh -t -i $env:USERPROFILE\.ssh\chungcu_vps root@<IP> "bash setup-vps.sh chungcu_vps.pub"
```

Nếu nhà cung cấp chưa gắn khóa cho root, hai lệnh trên hỏi **mật khẩu root** (lấy trên trang quản lý VPS). Đợi đến khi script in `XONG` (5–10 phút). Từ đó root và mật khẩu không đăng nhập được nữa; mất khóa thì vào bằng Console/VNC trên trang nhà cung cấp.
Nếu thấy `*** System restart required ***`: đăng nhập rồi `sudo reboot`.

Tạo lối tắt để chỉ cần gõ `ssh chungcu-vps` (lệnh này **ghi đè** `~/.ssh/config`; nếu tệp đã có nội dung khác thì mở bằng Notepad và thêm 4 dòng này vào cuối):

```powershell
Set-Content -Encoding ascii $env:USERPROFILE\.ssh\config "Host chungcu-vps`r`n  HostName <IP>`r`n  User chungcu`r`n  IdentityFile ~/.ssh/chungcu_vps`r`n"
ssh chungcu-vps
docker run --rm hello-world    # trên VPS: phải in "Hello from Docker!"
```

Lưu ý: Docker tự mở cổng của container qua iptables, vượt qua `ufw`. Vì vậy `docker-compose.yml` cố ý **không** mở cổng của DB và API; đừng thêm `ports:` cho hai dịch vụ này.

## 2. Lấy mã nguồn và cấu hình

**Tên miền:** trên duckdns.org tạo tên con, ô *current ip* điền **IP của VPS** (DuckDNS tự điền IP mạng nhà bạn, phải sửa), bấm *update ip*. Kiểm tra: `nslookup <tên>.duckdns.org` ra đúng IP VPS.

**Cho VPS quyền đọc repo** (repo private). Trên VPS:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/deploy_key -N ""
cat ~/.ssh/deploy_key.pub
```

Trên GitHub: repo → **Settings → Deploy keys → Add deploy key**, dán dòng vừa in, **không** tick *Allow write access*. Rồi trên VPS, từng lệnh một:

```bash
ssh-keyscan -t ed25519 github.com >> ~/.ssh/known_hosts
GIT_SSH_COMMAND="ssh -i ~/.ssh/deploy_key" git clone git@github.com:<tài-khoản>/<repo>.git /opt/chungcu
git -C /opt/chungcu config core.sshCommand "ssh -i ~/.ssh/deploy_key"
```

**Tạo `deploy/.env`** (khóa bí mật được ghi thẳng vào tệp, không phải sao chép tay):

```bash
cd /opt/chungcu/deploy
cp .env.example .env && chmod 600 .env
# Bỏ các dòng khóa đang trống rồi sinh khóa mới vào cuối tệp (lần đầu build image API: 5–10 phút, màn hình đứng yên)
sed -i -E '/^(POSTGRES_PASSWORD|JWT_ACCESS_SECRET|JWT_REFRESH_SECRET|VAPID_PUBLIC_KEY|VAPID_PRIVATE_KEY)=$/d' .env
./gen-secrets.sh >> .env
sed -i 's/^DOMAIN=.*/DOMAIN=<tên>.duckdns.org/' .env
sed -i 's/^VAPID_SUBJECT=.*/VAPID_SUBJECT=mailto:<email của bạn>/' .env
# Kiểm tra (không in khóa ra màn hình): phải ra 5, rồi đúng tên miền và email
grep -cE '^(POSTGRES_PASSWORD|JWT_ACCESS_SECRET|JWT_REFRESH_SECRET|VAPID_PUBLIC_KEY|VAPID_PRIVATE_KEY)=.+' .env
grep -E '^(DOMAIN|VAPID_SUBJECT)=' .env
```

SMTP điền sau bằng `nano .env` nếu có. `.env` chứa khóa bí mật: không commit, không gửi qua chat. Chỉ sinh khóa một lần lúc cài; đổi `JWT_*` sau này sẽ đăng xuất mọi người.

## 3. Chạy lần đầu

```bash
cd /opt/chungcu/deploy
./deploy.sh                 # build, khởi động, API tự áp migration, chờ https://<DOMAIN>/api/health
```

Lần đầu mất 10–20 phút trên máy 1 CPU. Xong khi thấy `API đã chạy: https://<DOMAIN>`.
Caddy tự xin chứng chỉ Let's Encrypt (cần DNS đã trỏ đúng IP và cổng 80/443 mở, kể cả tường lửa trên trang nhà cung cấp nếu có).

Tạo tài khoản admin đầu tiên (**không** chạy `db:seed` trên production: seed tạo tài khoản mẫu dùng chung mật khẩu):

```bash
docker compose exec api node scripts/create-admin.js --phone 09xxxxxxxx --name "Họ tên"
```

Lệnh in mật khẩu tạm một lần. Đăng nhập, đồng ý quyền riêng tư, đổi mật khẩu, rồi trong app:

1. **Tòa nhà** → thêm tòa (tên, địa chỉ, hạn thanh toán ngày 15, giờ lấy xe 04:00–09:00).
2. **Tài khoản quản lý** → tạo tài khoản cho chủ nhà / quản lý, gán tòa.
3. Quản lý đăng nhập → **Bảng giá** → nhập đơn giá thật → **Nhập từ Excel** → tải mẫu, điền phòng + người thuê, nhập. Danh sách mật khẩu tạm của người thuê hiện một lần: phát cho từng người rồi xóa tệp.

Không ai tự đăng ký được: admin tạo quản lý, quản lý tạo người thuê (qua **Người thuê → Tạo hợp đồng**, **Thêm người** trong hợp đồng, hoặc **Nhập từ Excel**).

## 4. Sao lưu hằng đêm

```bash
crontab -e
# Thêm dòng (2:30 sáng mỗi ngày):
30 2 * * * /opt/chungcu/deploy/backup.sh >> /var/backups/chungcu/backup.log 2>&1
```

`backup.sh` tạo `db-<thời gian>.dump` (database) và `uploads-<thời gian>.tar.gz` (ảnh, video), giữ `BACKUP_KEEP_DAYS` ngày (mặc định 30). Thư mục `/var/backups/chungcu` đã được `setup-vps.sh` tạo sẵn.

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
Ổ 20GB: thỉnh thoảng dọn cache build cũ bằng `docker builder prune -f` (`deploy.sh` đã tự xóa image cũ).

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

**Chuyển sang VPS khác:** làm lại mục 1–2 trên máy mới, chép `db-*.dump` và `uploads-*.tar.gz` sang rồi khôi phục như trên, đổi IP trên DuckDNS. Bản demo dữ liệu giả thì chỉ cần nhập lại tệp Excel.

## 7. Theo dõi

| Việc | Lệnh / công cụ |
|---|---|
| Trạng thái container | `docker compose ps` |
| Log API (JSON) | `docker compose logs -f --tail=200 api` |
| Log Caddy | `docker compose logs -f web` |
| Báo khi web sập | [UptimeRobot](https://uptimerobot.com) (miễn phí) kiểm tra `https://<DOMAIN>/api/health` mỗi 5 phút |
| Dung lượng ổ đĩa | `df -h` và `docker system df` |
| Sao lưu đêm qua | `tail /var/backups/chungcu/backup.log` |

## 8. Thử bản production trên máy (không cần VPS)

Cần Docker Desktop. Trong `deploy/`: `cp .env.example .env`, điền khóa từ `npm run secrets:gen -w backend`, giữ `DOMAIN=localhost`, rồi `docker compose up -d --build`. Mở `https://localhost` (trình duyệt cảnh báo chứng chỉ tự ký: bỏ qua). Xong thì `docker compose down -v` để xóa dữ liệu thử.

## 9. Lỗi thường gặp

| Thấy | Nghĩa là | Làm |
|---|---|---|
| `REMOTE HOST IDENTIFICATION HAS CHANGED` | Máy vừa được cài lại nên đổi dấu vân tay | Chỉ khi **chính bạn** vừa cài lại: `ssh-keygen -R <IP>` rồi kết nối lại |
| `Enter passphrase for key` hỏi lại nhiều lần | Gõ sai passphrase của khóa (không phải mật khẩu VPS) | Tắt bộ gõ tiếng Việt, gõ lại. Quên thì tạo khóa mới, thêm vào `~/.ssh/authorized_keys` qua Console của nhà cung cấp |
| `Permission denied (publickey)` khi `git clone` | Chưa thêm deploy key trên GitHub | Xem lại **Settings → Deploy keys** |
| `Could not get lock /var/lib/dpkg/lock-frontend` | Có một `apt` khác đang chạy (tự cập nhật lúc mới khởi động, hoặc cửa sổ khác đang chờ trả lời) | Đợi; trả lời câu hỏi ở cửa sổ kia. Đừng xóa tệp khóa |
| Hỏi về tệp cấu hình (`cloud.cfg`, `sshd_config`) khi cập nhật | Nhà cung cấp đã chỉnh tệp đó | Chọn **N** (giữ bản hiện tại) |
| `deploy.sh`: `API không lên sau 2 phút` | API hoặc Caddy lỗi | `docker compose ps` và `docker compose logs --tail=50 api web` |
| Build bị `Killed` / `exit code 137` | Hết RAM | Kiểm tra swap: `free -h` |

## 10. Bản demo công khai (giới thiệu dự án, CV)

Dùng khi muốn nhà tuyển dụng bấm link là vào xem được ngay, **không** dùng cho tòa thật.

- VPS và DB **riêng** cho demo, không chung với hệ thống thật. Làm như mục 1–3, chỉ khác trong `deploy/.env`: `DEMO_MODE=true`. **Không** chạy `admin:create`.
- Lần đầu API khởi động sẽ tự tạo dữ liệu giả: 1 tòa, 12 phòng, 13 người thuê, hóa đơn 2 tháng, phiếu hỗ trợ, chat, chợ. Sau đó tự xóa và tạo lại lúc **03:00** mỗi đêm.
- Trang đăng nhập có 3 nút **Vào vai Quản lý / Người thuê / Admin**, không cần mật khẩu. Trong app có dải "Bản demo" ở trên cùng.
- Bị tắt trên bản demo: đổi/đặt lại mật khẩu, sửa hồ sơ, tạo/khóa tài khoản quản lý, tải ảnh/video (tránh người lạ khóa tài khoản demo hoặc dùng máy chủ chứa tệp).
- Người xem vẫn làm được mọi thao tác nghiệp vụ trên dữ liệu chung (vd kết thúc hợp đồng P201, khóa tòa demo): người xem sau thấy thay đổi đó cho tới lần làm mới kế tiếp.
- Làm mới ngay (không chờ 03:00): `docker compose exec api node scripts/demo-reset.js`.
- An toàn: lệnh làm mới **từ chối chạy** nếu DB có dữ liệu không do bản demo tạo, và nút "Dùng thử" chỉ hoạt động trên DB demo. Dù vậy, đừng bao giờ bật `DEMO_MODE` trên hệ thống có người dùng thật.
- Thử trên máy: tạo DB `chungcu_demo`, chạy API với `DEMO_MODE=true` và `DATABASE_URL` trỏ vào DB đó (`npm run demo:reset -w backend` để tạo dữ liệu).

## Bảo mật khi vận hành

- SSH chỉ đăng nhập bằng khóa, root bị tắt (`setup-vps.sh` đã cấu hình trong `/etc/ssh/sshd_config.d/00-chungcu.conf`). Log `/var/log/auth.log` sẽ đầy các lần dò mật khẩu từ internet: bình thường, chúng không vào được.
- `deploy/.env` quyền 600; không ai ngoài quản trị VPS đọc được.
- Không mở cổng PostgreSQL ra ngoài. Cần xem DB thì `docker compose exec db psql -U chungcu`.
- Ảnh trong app chỉ tải được qua đường dẫn có chữ ký ngắn hạn; không cấu hình Caddy phục vụ thẳng thư mục tải lên.
- Lộ dữ liệu / nghi bị xâm nhập: xem [SECURITY.md](SECURITY.md) mục 10 (đổi `JWT_*` để đăng xuất mọi người, khóa tài khoản liên quan).
