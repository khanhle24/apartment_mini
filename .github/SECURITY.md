# Security policy

**English** · [Tiếng Việt](#tiếng-việt)

## Reporting a vulnerability

Please do **not** open a public issue for security problems.

Report it privately through GitHub: open the **Security** tab of this repository and click **Report a vulnerability**. Include the steps to reproduce, what an attacker could do, and the version or commit you tested.

You should get a first reply within 7 days. Once the issue is confirmed and fixed, the advisory will be published and you will be credited unless you prefer not to be.

## Scope

- The code on the `main` branch: the API in `backend/`, the web app in `frontend/`, and the deployment files in `deploy/`.
- The public demo, if one is running, uses fake data that is reset every night. Please do not run automated scanners or load tests against it.

The security design and the status of each control are documented (in Vietnamese) in [docs/SECURITY.md](../docs/SECURITY.md).

## Tiếng Việt

Phát hiện lỗ hổng bảo mật: **đừng** mở issue công khai. Hãy báo riêng qua tab **Security** của repo → **Report a vulnerability**, kèm các bước tái hiện, tác hại có thể xảy ra và phiên bản hoặc commit đã thử. Bạn sẽ nhận được phản hồi đầu tiên trong vòng 7 ngày.

Thiết kế bảo mật và trạng thái từng mục: [docs/SECURITY.md](../docs/SECURITY.md).
