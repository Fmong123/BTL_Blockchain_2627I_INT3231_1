# Bàn giao cập nhật — nhánh `phong_branch`

Tài liệu bàn giao cho đợt rà soát toàn hệ thống, sửa lỗi đồng bộ và bổ sung tuân thủ Luật Sở hữu trí tuệ / Trí tuệ nhân tạo (dựa trên `main` sau khi hợp nhất `ngyn_branch` tại mốc `d8e90eb`).

---

## 1. Tóm tắt những gì đã thay đổi

### 1.1. Tuân thủ Luật SHTT Việt Nam (2026) & Minh bạch AI
Đối chiếu theo **Luật SHTT hợp nhất (`160/2026/VBHN-VPQH`, sửa đổi bởi Luật `131/2025/QH15`)** và **Điều 5a Nghị định `134/2026/NĐ-CP`**:

- **Schema & Migration `0007_ai_disclosure.sql`:**
  - Thêm 3 cột vào `work_details`: `ai_usage`, `ai_disclosure`, `ai_training_policy` (có giá trị mặc định tương thích ngược hoàn toàn với dữ liệu và bản nháp cũ).
  - Cập nhật trigger `bqs_work_revision_payload` để `work_revisions` tự lưu lịch sử thay đổi các trường AI.
  - Cập nhật `/api/copyright/health` kiểm tra thêm 3 cột mới (báo `migration-required` nếu chưa chạy `db:migrate`).
- **Khai báo mức độ sử dụng AI & bảo lưu huấn luyện AI (TDM opt-out):**
  - Hỗ trợ 4 trạng thái `aiUsage`: `none` (con người trực tiếp sáng tạo), `assisted` (AI hỗ trợ — **bắt buộc** mô tả công cụ AI và đóng góp sáng tạo quyết định của con người), `generated` (AI tự động tạo — hiện cảnh báo rõ không phát sinh quyền tác giả theo Điều 5a NĐ `134/2026/NĐ-CP`), `unspecified` (dữ liệu cũ).
  - Hỗ trợ 4 mức `aiTrainingPolicy`: `disallow` (mặc định khi tạo mới: bảo lưu quyền, không cho dùng huấn luyện AI theo khoản 5 Điều 7), `allow_with_permission`, `allow_non_commercial`, `unspecified`.
  - Nhắc rõ ở mục **Tác giả, chủ sở hữu và đại diện** không khai tên hệ thống/công cụ AI làm tác giả.
- **Điều khoản giấy phép phiên bản v3 (`utils/licenseTerms.ts`):**
  - Bổ sung: quyền sử dụng **không độc quyền**, phạm vi lãnh thổ, bảo toàn **quyền nhân thân** (Điều 19, Điều 47), **cấm dùng tác phẩm để huấn luyện/tinh chỉnh AI** nếu không có thỏa thuận riêng, và **trách nhiệm bồi thường/khắc phục khi vi phạm** (Điều 48).
  - Các bản điều khoản v2 đã ký lưu trong PostgreSQL vẫn giữ nguyên bất biến.
- **Cập nhật ngữ cảnh pháp lý (`LegalContext.tsx` & `LicenseCard.tsx`):**
  - Bổ sung dẫn chiếu Luật `131/2025/QH15`, VBHN `160/2026`, Điều 5a NĐ `134/2026/NĐ-CP`, Điều 19/47–48 và lưu ý chỉ thu hồi giấy phép trước hạn khi có căn cứ chấm dứt hợp lệ.

### 1.2. API, cộng tác & kiểm tra testnet
- **Thu hồi / từ chối đề xuất nguồn gốc đang chờ (`origins`):**
  - Thêm `DELETE /api/copyright/origins` cho phép ví đề xuất (`targetWallet`) thu hồi hoặc ví bản nguồn (`sourceWallet`) từ chối đề xuất chưa xác nhận (`confirmedAt IS NULL`); bản đã xác nhận không thể xóa.
  - Bổ sung nút **Thu hồi đề xuất / Từ chối đề xuất** trên UI `WorkOrigins.tsx` và nhắc căn cứ tác phẩm phái sinh theo Điều 14, Điều 20 Luật SHTT.
- **Chống ghi đè âm thầm mã mở niêm phong (`seals/route.ts`):**
  - Trả `409 Conflict` nếu tác phẩm đã công khai một mã mở khác; giữ idempotent `200 OK` nếu gửi lại đúng mã đã công khai.
- **Đồng bộ script kiểm tra Sepolia (`scripts/check-testnet.mts`):**
  - Kiểm tra đầy đủ cả 11 bảng và các cột mới tới migration `0007` (khớp `/api/copyright/health`), đồng thời sửa regex lọc lỗi cho `COPYRIGHT_RPC_URL`.

### 1.3. Sửa lỗi giao diện, liên kết & cấu hình
- **Liên kết giao dịch theo mạng:** Thay link hardcode `/blockexplorer/transaction/...` bằng `transactionUrl(...)` trong `LicenseHistory.tsx` và `WorkLicenses.tsx` để hoạt động đúng trên cả Hardhat local lẫn Sepolia Etherscan.
- **Xem trước Video MP4 & Accessibility:** Bổ sung `<video controls preload="metadata">` cho `WorkType.Video` và dùng `useId()` thay cho `id="work-file"` cố định trong `WorkFilePicker.tsx`.
- **Điều hướng & đồng bộ cache:**
  - `Header.tsx`: giữ tab **Quản lý của tôi** sáng khi vào `/my/profile`.
  - `WorkDetailsPanel.tsx`: invalidate cache `["copyright", "work-groups"]` sau khi lưu hồ sơ để link phát hành trên `/works/groups/[id]` cập nhật ngay.
  - `RegisterWorkForm.tsx`: reset đầy đủ `title`, `details`, `rightsConfirmed`, `publicConfirmed` khi bấm **Đăng ký tác phẩm khác**.
  - `WorkSharePanel.tsx`: chuẩn hóa thông báo sao chép thành `"Đã sao chép liên kết."`.
  - Chuẩn hóa lỗi ký/giao dịch ví bằng `getParsedError` tại `DraftSeals`, `WorkCredits`, `WorkOrigins`, `LicenseTermsPanel`, `WalletSession`.
  - Cập nhật `tsconfig.json` (loại trừ `.next-*`), metadata `app/layout.tsx`, `app/my/page.tsx`, unit/integration tests và tài liệu (`README.md`, `docs/ARCHITECTURE.md`, `KE_HOACH_DU_AN.md`).

---

## 2. Cách bật hệ thống (Local)

Yêu cầu: **Node.js >= 22.10** (khuyến nghị Node 24), **Yarn 4.13.0**, **PostgreSQL 16 (UTF-8)** (hoặc Docker). Trên Windows PowerShell nếu `yarn` bị chặn execution policy, dùng `yarn.cmd`.

### Bước 1: Cài đặt và cấu hình môi trường
```powershell
corepack enable
yarn.cmd install --immutable
```

1. Khởi chạy PostgreSQL local (nếu dùng Docker Compose):
   ```powershell
   $env:BQS_POSTGRES_PASSWORD = "mat-khau-local-cua-ban"
   docker compose up -d --wait
   ```
2. Sao chép `packages/nextjs/.env.example` thành `packages/nextjs/.env.local` và điền:
   - `DATABASE_URL=postgresql://postgres:<mat-khau>@127.0.0.1:5432/banquyenso`
   - `IRON_SESSION_SECRET=<chuoi-ngau-nhien-it-nhat-32-ky-tu>` (sinh bằng `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`)
   - `SIWE_ORIGIN=http://localhost:3000`
   - `COPYRIGHT_RPC_URL=http://127.0.0.1:8545`
   - `NEXT_PUBLIC_COPYRIGHT_NETWORK=hardhat`
3. **Chạy migration DB (bắt buộc để áp dụng `0007_ai_disclosure.sql`):**
   ```powershell
   yarn.cmd db:migrate
   yarn.cmd db:seed
   ```

### Bước 2: Mở 3 terminal chạy hệ thống
```powershell
# Terminal 1 — Blockchain local (giữ mở)
yarn.cmd chain
```

```powershell
# Terminal 2 — Deploy WorkRegistry, sinh ABI và nạp dữ liệu mẫu
yarn.cmd deploy
yarn.cmd demo:seed
```

```powershell
# Terminal 3 — Frontend & API Next.js (mặc định http://localhost:3000)
yarn.cmd start
```

### Bước 3: Kiểm tra dịch vụ sẵn sàng
Mở `http://localhost:3000/api/copyright/health`. Kết quả đúng là:
```json
{ "blockchain": "ready", "profiles": "ready" }
```
*(Nếu `profiles` báo `migration-required`, chạy lại `yarn.cmd db:migrate` rồi tải lại.)*

---

## 3. Thử từng chức năng ở đâu?

Tài khoản mẫu trên Hardhat local sau `yarn.cmd demo:seed`:
- **Ví #0:** Admin (pause/unpause tại `/debug`)
- **Ví #1:** Chủ đăng ký 3 tác phẩm mẫu (ảnh, WAV, PDF) và cấp giấy phép
- **Ví #2:** Người nhận 3 giấy phép (#1 còn hạn, #2 đã thu hồi, #3 hết hạn)
- **Ví #3:** Người ngoài (dùng thử phân quyền / lời mời / nguồn gốc chéo ví)

| Chức năng cần thử | Đường dẫn (URL) | Cách thao tác & kết quả kỳ vọng |
| --- | --- | --- |
| **Danh sách & lọc tác phẩm (gồm MP4)** | `/works` (hoặc `/`) | Tìm theo tên/ví/hash, lọc theo 4 loại (Ảnh, Bản ghi âm, Tài liệu PDF, Video MP4), bật **Chỉ tác phẩm của tôi**, kiểm tra badge số giấy phép hiệu lực. |
| **Đăng ký mới + Khai báo AI + Xem trước MP4** | `/works/register` | Kết nối ví đúng mạng → chọn tệp (thử ảnh/PDF/MP3/WAV hoặc **MP4** để thấy trình phát `<video>` xem trước) → ở bước 2 thử chọn **Mức độ sử dụng AI**:<br>• Chọn **Có sử dụng AI hỗ trợ** → bỏ trống ô mô tả sẽ bị chặn; điền mô tả đóng góp con người sẽ qua bước 3.<br>• Chọn **Do AI tự động tạo ra** → hiện cảnh báo vàng về Điều 5a NĐ `134/2026`.<br>• Kiểm tra mục **Chính sách huấn luyện AI (TDM)** mặc định bảo lưu quyền.<br>→ Bước 3 xác nhận 2 ô, đăng nhập SIWE, ký giao dịch → bấm **Đăng ký tác phẩm khác** để kiểm tra form reset sạch. |
| **Xem chi tiết, sửa hồ sơ AI & lịch sử chỉnh sửa** | `/works/verify?hash=<SHA-256>` | Xem mục **Mức độ sử dụng AI · tự khai** và **Chính sách huấn luyện AI (TDM) · tự khai**. Bằng ví đăng ký, bấm **Sửa hồ sơ tác phẩm** đổi trạng thái AI/link phát hành, lưu rồi mở **Lịch sử hồ sơ** để thấy các trường AI được ghi vết thay đổi. |
| **Cấp phép điều khoản v3 & chấp thuận** | `/works/verify?hash=<SHA-256>#giay-phep` và `/my` | Ví đăng ký mở chi tiết tác phẩm → nhập ví nhận + hạn → đăng nhập SIWE → **Kiểm tra giấy phép** để xem **Điều khoản v3** (không độc quyền, bảo toàn quyền nhân thân, không huấn luyện AI, trách nhiệm vi phạm) → ký cấp. Đổi sang ví nhận → `/my` → tab **Giấy phép nhận** → mở khung điều khoản, đánh dấu đồng ý và ký chấp thuận. Thử bấm **Thu hồi giấy phép** để xem cảnh báo căn cứ thu hồi hợp lệ. |
| **Tra cứu, in & tải PDF / JSON giấy phép** | `/licenses/1`, `/licenses/2`, `/licenses/3` | Kiểm tra hiển thị đủ 3 trạng thái, QR, link giao dịch dùng `transactionUrl`, nút **In / Tải PDF** (**In giấy phép**, **Tải PDF về máy**, và **Tải dữ liệu đối chiếu JSON** khi đăng nhập bằng ví cấp/nhận). |
| **Sơ đồ nguồn gốc & thu hồi / từ chối đề xuất** | `/works/verify?hash=<SHA-256>` và `/my` (tab **Nguồn gốc**) | Đăng ký 1 tác phẩm mới bằng ví khác (ví dụ Ví #2) → vào chi tiết tác phẩm mới → khối **Sơ đồ nguồn gốc** → **Khai bản nguồn** dán hash tác phẩm cũ của Ví #1 (thấy lưu ý Điều 14, 20) → ký đề xuất.<br>• Thử bấm **Thu hồi đề xuất** ngay trên Ví #2 hoặc đổi sang Ví #1 → `/my` → tab **Nguồn gốc** → bấm **Từ chối đề xuất** hoặc **Ký xác nhận nguồn gốc**. |
| **Niêm phong bản nháp & đối chiếu** | `/works/seals` và `/works/verify?hash=<SHA-256>` | Chọn tệp → **Ghi dấu niêm phong** (giao dịch 0 ETH về chính ví) → tải tệp JSON mã mở → kéo xuống **Đối chiếu niêm phong** kiểm tra khớp tệp/giao dịch. Sau khi đăng ký đúng tệp bằng cùng ví, vào trang chi tiết bấm **Gắn mã mở niêm phong** (gắn mã mở khác cùng tác phẩm sẽ bị từ chối `409`). |
| **Hồ sơ phiên bản & đồng bộ link phát hành** | `/works/groups/<id>` | Từ chi tiết tác phẩm bấm **Tạo hồ sơ phiên bản**, thêm phiên bản cùng ví, kiểm tra nút **Sao chép liên kết** báo `"Đã sao chép liên kết."`. Quay lại chi tiết sửa link YouTube/Spotify/SoundCloud rồi mở lại `/works/groups/<id>` để thấy link cập nhật ngay. |
| **Hồ sơ ví & highlight tab điều hướng** | `/my/profile` | Mở **Quản lý của tôi → Hồ sơ của tôi**, kiểm tra tab **Quản lý của tôi** trên thanh header vẫn giữ trạng thái đang chọn. |
| **Công cụ quản trị & Explorer** | `/debug`, `/blockexplorer` | Dùng Ví #0 thử `pause`/`unpause` ở `/debug`; kiểm tra link giao dịch ở `LicenseHistory` và thông báo cấp phép điều hướng đúng theo mạng. |

---

## 4. Lệnh kiểm chứng tự động

```powershell
# Kiểm thử smart contract (25 test) và quy tắc frontend (47 test)
yarn.cmd test

# Kiểm tra TypeScript hai package
yarn.cmd hardhat:check-types
yarn.cmd next:check-types

# Kiểm tra lint & migration Drizzle
yarn.cmd lint
Push-Location packages/nextjs; .\node_modules\.bin\drizzle-kit.cmd check; Pop-Location

# Build production (dùng thư mục riêng nếu đang chạy dev server)
yarn.cmd next:build

# Kiểm thử tích hợp API + PostgreSQL (chỉ chạy trên môi trường local riêng)
yarn.cmd test:copyright
```

*(Nếu triển khai Sepolia, chạy thêm `node --env-file=packages/nextjs/.env.sepolia.local .yarn/releases/yarn-4.13.0.cjs testnet:check` sau khi đã chạy `db:migrate` trên database cloud.)*
