#!/usr/bin/env bash
# Chuẩn bị một VPS Ubuntu 22.04/24.04 MỚI để chạy Chung Cư Mini. Chạy MỘT lần bằng root, từ máy Windows:
#   scp setup-vps.sh <khóa>.pub root@<IP>:
#   ssh -t root@<IP> "bash setup-vps.sh <khóa>.pub"
# Việc làm (chạy lại nhiều lần vẫn an toàn):
#   cập nhật hệ thống → tài khoản chungcu (chỉ đăng nhập bằng khóa SSH đưa vào) → swap 2GB
#   → tường lửa (22, 80, 443) → tắt đăng nhập root và mật khẩu qua SSH → Docker (giới hạn log).
set -euo pipefail

APP_USER=chungcu
KEY_FILE="${1:-}"

say() { printf '\n==> %s\n' "$*"; }
die() {
  printf 'LỖI: %s\n' "$*" >&2
  exit 1
}

[ "$(id -u)" -eq 0 ] || die "Hãy chạy bằng root."
[ -n "$KEY_FILE" ] && [ -s "$KEY_FILE" ] || die "Thiếu tệp khóa công khai. Cách chạy: bash setup-vps.sh <khóa>.pub"
# Khóa phải đúng một dòng hợp lệ, nếu không sẽ tự khóa mình ngoài máy khi tắt mật khẩu
ssh-keygen -l -f "$KEY_FILE" >/dev/null 2>&1 || die "$KEY_FILE không phải khóa công khai SSH hợp lệ."
grep -q '^ssh-' "$KEY_FILE" || die "$KEY_FILE phải bắt đầu bằng ssh-ed25519 hoặc ssh-rsa."
. /etc/os-release
case "$VERSION_ID" in 22.04 | 24.04) ;; *) die "Cần Ubuntu 22.04 hoặc 24.04 (máy đang là $PRETTY_NAME)." ;; esac

APT=(apt-get -y -o DPkg::Lock::Timeout=900 -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)
export DEBIAN_FRONTEND=noninteractive

say "1/6 Cập nhật hệ thống (vài phút; giữ nguyên các tệp cấu hình nhà cung cấp đã chỉnh)"
"${APT[@]}" update
"${APT[@]}" upgrade
"${APT[@]}" install ca-certificates curl git ufw unattended-upgrades
# Tự cài bản vá bảo mật hằng ngày
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' >/etc/apt/apt.conf.d/20auto-upgrades

say "2/6 Tài khoản $APP_USER (đăng nhập bằng khóa SSH, sudo không hỏi mật khẩu)"
id "$APP_USER" >/dev/null 2>&1 || adduser --disabled-password --gecos "" "$APP_USER"
usermod -aG sudo "$APP_USER"
install -d -m 700 -o "$APP_USER" -g "$APP_USER" "/home/$APP_USER/.ssh"
AUTH="/home/$APP_USER/.ssh/authorized_keys"
touch "$AUTH"
grep -qxF "$(head -n1 "$KEY_FILE")" "$AUTH" || head -n1 "$KEY_FILE" >>"$AUTH"
chown "$APP_USER:$APP_USER" "$AUTH"
chmod 600 "$AUTH"
# Tài khoản không có mật khẩu (chỉ vào được bằng khóa có passphrase), nên sudo không hỏi mật khẩu
echo "$APP_USER ALL=(ALL) NOPASSWD:ALL" >/etc/sudoers.d/90-$APP_USER
chmod 440 /etc/sudoers.d/90-$APP_USER
visudo -cf /etc/sudoers.d/90-$APP_USER >/dev/null
install -d -o "$APP_USER" -g "$APP_USER" /opt/chungcu
install -d -o "$APP_USER" -g "$APP_USER" /var/backups/chungcu

say "3/6 Swap 2GB (để build không hết RAM trên máy 2GB)"
if ! swapon --show=NAME --noheadings | grep -qx /swapfile; then
  [ -f /swapfile ] || fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
fi
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab

say "4/6 Tường lửa: chỉ mở SSH (22), HTTP (80), HTTPS (443)"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null
ufw --force enable >/dev/null

say "5/6 SSH: tắt đăng nhập root và đăng nhập bằng mật khẩu"
# Tệp 00-* được đọc trước các tệp của nhà cung cấp (vd 50-cloud-init.conf); với sshd giá trị đọc trước được giữ
cat >/etc/ssh/sshd_config.d/00-chungcu.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
EOF
sshd -t || die "Cấu hình SSH lỗi, chưa áp dụng."
effective="$(sshd -T | grep -E '^(permitrootlogin|passwordauthentication) ')"
echo "$effective" | grep -qx 'permitrootlogin no' || die "PermitRootLogin chưa thành no: $effective"
echo "$effective" | grep -qx 'passwordauthentication no' || die "PasswordAuthentication chưa thành no: $effective"
systemctl restart ssh

say "6/6 Docker (log mỗi container tối đa 30MB để không đầy ổ)"
command -v docker >/dev/null 2>&1 || curl -fsSL https://get.docker.com | sh
install -d /etc/docker
if [ ! -f /etc/docker/daemon.json ]; then
  echo '{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }' >/etc/docker/daemon.json
  systemctl restart docker
fi
usermod -aG docker "$APP_USER"

cat <<EOF

XONG. Từ giờ:
  - Đăng nhập: ssh $APP_USER@<IP> bằng khóa vừa đưa vào (root và mật khẩu đã bị tắt).
  - Thư mục cài đặt: /opt/chungcu (thuộc $APP_USER).
  - Ổ đĩa: $(df -h / | awk 'NR==2 {print $4 " trống / " $2}'), RAM + swap: $(free -h | awk '/Mem/ {print $2}') + $(free -h | awk '/Swap/ {print $2}').
Nếu có thông báo cần khởi động lại (*** System restart required ***), chạy: sudo reboot
EOF
