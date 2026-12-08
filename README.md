# Bản Quyền Số — ghi nhận và quản lý quyền sử dụng tác phẩm

Đồ án blockchain cho nhóm hai người, phát triển từ **Scaffold-ETH 2** và demo đăng ký/xác minh hiện có. Luồng nghiệp vụ: **đăng ký → xác minh → cấp giấy phép có hạn → kiểm tra → thu hồi hoặc cấp lại**.

Hỗ trợ ảnh JPG/JPEG, PNG, WebP (20 MiB), PDF (20 MiB), MP3/WAV (100 MiB) và MP4 (500 MiB trên WorkRegistry có hỗ trợ video). Trình duyệt tính SHA-256 theo từng phần của tệp. Blockchain lưu hash và metadata. Người dùng giữ tệp gốc.

Hồ sơ tác phẩm có thể lưu tối đa năm link phát hành công khai từ YouTube, Spotify và SoundCloud. Có thể mở link trên trang chi tiết hoặc cập nhật bằng ví đăng ký. Lịch sử hồ sơ ghi nhận các lần đổi link. Hash dùng để đối chiếu tệp đã đăng ký.

Trong chi tiết tác phẩm, chọn **Tạo hồ sơ phiên bản** để gom các tệp do cùng ví đăng ký. Trang hồ sơ có QR chung, link phát hành và đường dẫn đến giấy phép của từng tệp. Chọn **Mời đồng tác giả** trên phiên bản cần xác nhận. Ví được mời mở **Quản lý của tôi → Lời mời** rồi ký xác nhận vai trò cho chính phiên bản đó. Tên, vai trò và ví chỉ xuất hiện trong hồ sơ công khai sau khi ký. Ví đã gửi có thể thu hồi lời mời đang chờ.

- **Niêm phong bản nháp.** Từ trang đăng ký, chọn **Niêm phong bản nháp trước khi công bố**. Ví gửi giao dịch 0 ETH về chính địa chỉ của mình để ghi dấu. Tải và giữ riêng mã mở JSON cùng tệp gốc. Có thể đối chiếu cả hai ngay trong trình duyệt. Khi đăng ký đúng tệp bằng cùng ví, chọn **Gắn mã mở niêm phong** nếu muốn công khai dấu đã ghi trước đó.
- **Sơ đồ nguồn gốc.** Trên bản phát triển, chọn **Khai bản nguồn** và dán hash hoặc link xác minh của bản đã đăng ký trước. Nếu hai tệp thuộc hai ví, ví đăng ký bản nguồn ký trong **Quản lý của tôi → Nguồn gốc** (có thể thu hồi hoặc từ chối khi đang chờ). Quan hệ đã ký xuất hiện trên trang chi tiết và hồ sơ phiên bản liên quan.
- **Minh bạch AI và bảo lưu huấn luyện AI.** Hồ sơ tác phẩm tự khai hỗ trợ khai báo mức độ sử dụng AI (không dùng AI, AI hỗ trợ có đóng góp sáng tạo quyết định của con người, hoặc nội dung AI tự động tạo kèm cảnh báo không phát sinh quyền tác giả theo Điều 5a Nghị định 134/2026/NĐ-CP) và tuyên bố chính sách huấn luyện AI / TDM opt-out (khoản 5 Điều 7 Luật SHTT sửa đổi 131/2025/QH15).

## Phạm vi local và phương án triển khai

Với thời hạn của nhóm hai người, ưu tiên demo local. Có hai mức triển khai để lựa chọn:

- **Demo theo phiên:** Hardhat hiện có, PostgreSQL local và Next.js. Giữ node mở trong buổi demo; khởi động lại node cần deploy và tạo lại dữ liệu blockchain.
- **Local giữ dữ liệu blockchain qua lần khởi động:** phương án tiếp theo cần chọn node hỗ trợ lưu trạng thái và bổ sung quy trình khôi phục/kiểm chứng. Repo hiện chưa triển khai mức này; PostgreSQL lưu bền riêng không làm dữ liệu Hardhat trong RAM tồn tại sau khi tắt node.

File gốc vẫn do người dùng giữ; repo chưa có kho lưu file gốc. Nếu cần triển khai dùng chung sau này, có hướng dẫn tùy chọn [Sepolia + Vercel + PostgreSQL cloud](docs/TESTNET_DEPLOYMENT.md). Cloud không phải điều kiện để chạy hoặc nghiệm thu bản local. Frontend và API dùng chung `NEXT_PUBLIC_COPYRIGHT_NETWORK`; cấu hình Sepolia thiếu sẽ báo chưa triển khai, không dùng địa chỉ local thay thế.

## Chạy local

Yêu cầu Node.js >= 22.10.0 (khuyến nghị Node 24), Yarn 4.13.0 và Git. Chạy tại root chứa package.json/yarn.lock:

```sh
corepack enable
yarn install --immutable
```

Mỗi lệnh ở một terminal riêng; giữ blockchain và frontend mở:

```sh
# Terminal 1: blockchain local
yarn chain

# Terminal 2: đợi RPC sẵn sàng rồi triển khai contract và sinh ABI
yarn deploy

# Terminal 3: frontend
yarn start
```

Mở địa chỉ Next.js thông báo, mặc định http://localhost:3000. Mạng local: RPC http://127.0.0.1:8545, chain ID 31337. Có thể dùng Burner Wallet hoặc MetaMask với ví thử nghiệm; dùng faucet để nhận ETH local. Không cần kết nối ví để tra cứu/xác minh.

### Bật hồ sơ, SIWE và điều khoản

1. Tạo cơ sở dữ liệu PostgreSQL bằng UTF-8. Nếu dùng Docker, đặt biến môi trường `BQS_POSTGRES_PASSWORD` cho phiên terminal rồi chạy `docker compose up -d --wait`. Compose chỉ mở cổng 5432 trên máy local.
2. Sao chép `packages/nextjs/.env.example` thành `packages/nextjs/.env.local`. Điền `DATABASE_URL` theo dạng `postgresql://postgres:<mật-khẩu-đã-URL-encode>@127.0.0.1:5432/banquyenso`. Đặt `IRON_SESSION_SECRET` bằng khóa ngẫu nhiên tối thiểu 32 ký tự. Có thể sinh khóa bằng `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
3. Đặt `SIWE_ORIGIN` đúng địa chỉ trình duyệt đang mở, gồm scheme, tên máy và cổng. Mặc định `http://localhost:3000`. `COPYRIGHT_RPC_URL` phải trỏ tới chính Hardhat mà frontend đang dùng. Sau khi sửa cấu hình, khởi động lại frontend.
4. Tại root, chạy `yarn db:migrate` rồi `yarn db:seed` nếu cần hồ sơ mẫu. Migration có thể chạy lại. Seed chỉ chạy với database local và giữ các hồ sơ đã có.

Nếu chạy trên PowerShell và Yarn bị chặn, thay `yarn` bằng `yarn.cmd`. Có thể dùng một PostgreSQL UTF-8 đã có thay Compose. Hồ sơ, đăng nhập và điều khoản cần Next.js có server runtime. Luồng đăng ký mới và cấp phép trên giao diện cần PostgreSQL và đăng nhập ví để lưu hồ sơ/điều khoản trước khi gửi giao dịch. Tra cứu blockchain và thu hồi vẫn hoạt động khi API hồ sơ chưa sẵn sàng.

Xem [kiểm tra dịch vụ, sao lưu và khôi phục local](docs/LOCAL_OPERATIONS.md).

## Tạo bộ dữ liệu demo

Sau deploy, chạy:

```sh
yarn demo:seed
```

Script chỉ dùng node local và từ chối chain ID khác 31337. Script sinh file mẫu tại `packages/hardhat/demo` cùng `manifest.json` chứa hash, địa chỉ ví và contract:

| Tài khoản Hardhat | Vai trò |
| --- | --- |
| #0 | Admin: pause/unpause qua Debug |
| #1 | Người đăng ký ba tác phẩm và cấp giấy phép |
| #2 | Người nhận các giấy phép |
| #3 | Người ngoài để thử phân quyền |

Giấy phép #1 cho ảnh còn hiệu lực, #2 cho audio đã thu hồi, #3 cho PDF hết hạn. Script tăng thời gian chain **61 giây** để có ngay trạng thái hết hạn. File gốc có thể chọn lại ở trang xác minh; âm thanh là WAV PCM 440 Hz dài 0,25 giây, ảnh là PNG 1 pixel, PDF tối giản, đều do code sinh.

Seed dừng nếu contract đã có giấy phép để giữ dữ liệu hiện tại. **Hardhat local lưu dữ liệu trong RAM: dừng/khởi động lại node sẽ mất các đăng ký và giấy phép cũ.** Chỉ tạo lại bộ mẫu trên một node kiểm thử riêng; không reset node người dùng để kiểm tra giao diện. Tài khoản/khóa Hardhat chỉ dùng thử nghiệm local, không dùng làm ví deploy Sepolia hay mạng thật.

## Sử dụng

1. **Đăng ký:** kết nối ví đúng mạng → chọn tệp → nhập đầy đủ tên, tóm tắt, ngày hoàn thành, người sáng tác, chủ sở hữu và căn cứ quyền → kiểm tra hồ sơ → xác nhận kê khai/công khai và đăng nhập SIWE → lưu hồ sơ nháp chuẩn bị → ký giao dịch → đối chiếu receipt và hoàn tất hồ sơ. Mỗi nội dung chuẩn bị khác nhau có mã `preparationId` riêng; bước hoàn tất dùng đúng mã này để tránh lấy nhầm hồ sơ giữa các tab. Sau receipt, server đối chiếu ví/hash/metadata và lưu hồ sơ công khai. Nếu lưu lỗi hoặc chờ giao dịch bị ngắt, dùng **Đối chiếu giao dịch và lưu hồ sơ**; không đăng ký lần hai. Có thể khôi phục bằng mã giao dịch, hash tệp và mã hồ sơ chuẩn bị tại cuối trang; khôi phục cũ không có mã chỉ tự chọn khi có đúng một hồ sơ nháp phù hợp. File trùng bị chặn dù dùng ví khác.
2. **Tác phẩm:** tìm theo tên/ví/hash, lọc loại hoặc ví của tôi, phân trang 10 bản ghi. Tìm/lọc áp dụng trên toàn tập bản ghi đã đọc.
3. **Xác minh:** chọn file hoặc nhập hash; không cần ví. Nút Xem bản ghi mở `/works/verify?hash=...`, giữ tương thích đường dẫn bàn giao.
4. **Cấp phép:** trong chi tiết, ví đăng ký nhập người nhận và hạn theo giờ Việt Nam, mặc định 30 ngày. Đăng nhập SIWE, bấm **Kiểm tra giấy phép**, xác nhận thẩm quyền rồi ký để lưu bản điều khoản v3 (không độc quyền, bảo toàn quyền nhân thân Điều 19/47, cấm huấn luyện AI nếu không có thỏa thuận riêng, trách nhiệm vi phạm Điều 48; các bản v2 đã lưu trước đó vẫn giữ nguyên bất biến). Nếu giao dịch đã thành công nhưng lưu điều khoản lỗi, mở thẻ giấy phép và gắn lại điều khoản. Ví nhận đăng nhập, đọc bản đã lưu, đánh dấu đồng ý rồi ký chấp thuận.
5. **Quản lý của tôi:** xem tác phẩm, giấy phép đã nhận và vào Hồ sơ của tôi để tạo hồ sơ tác giả hoặc tổ chức. Trong chi tiết tác phẩm, ví đăng ký có thể bổ sung vai trò, căn cứ quyền và liên kết YouTube, Spotify hoặc SoundCloud. Các trường công khai được gắn nhãn tự khai.
6. **Thu hồi:** ví đăng ký xác nhận thu hồi; người nhận thấy trạng thái cập nhật. Sau hết hạn/thu hồi, cấp lại sinh mã mới và giữ lịch sử.
7. **Chia sẻ:** trong chi tiết tác phẩm, mở Chia sẻ trang xác minh để lấy QR hoặc sao chép liên kết. Người nhận không cần ví để tra cứu. URL localhost chỉ mở được trên máy đang chạy app.
8. **In hoặc tải giấy phép:** bấm Tra cứu / In giấy phép trên thẻ để mở `/licenses/<id>`, rồi **In / Tải PDF** → **In giấy phép** (hộp thoại in) hoặc **Tải PDF về máy** (file `giay-phep-<id>.pdf`). Cả hai cập nhật blockchain và điều khoản trước khi xuất. PDF A4 có font tiếng Việt, thời hạn, trạng thái tại block đối chiếu, điều khoản/chấp thuận và QR kiểm tra lại. QR gắn giao dịch, block và contract để không nhầm mã giấy phép sau reset chain. Giấy phép có thể bị thu hồi hoặc hết hạn sau khi xuất.

**Hiệu lực trên blockchain và chấp thuận điều khoản là hai trạng thái độc lập.** WorkRegistry V1 không yêu cầu người nhận ký chấp thuận để giấy phép có hiệu lực. Chữ ký chấp thuận lưu trong PostgreSQL, không sửa trạng thái contract. Lỗi API không được diễn giải là chưa ký; giao diện báo không xác định được nội dung/tình trạng chấp thuận.

Chỉ ví đăng ký được cấp/thu hồi, admin không làm thay. Mỗi cặp tác phẩm–người nhận chỉ có một giấy phép còn hiệu lực. Không cấp cho ví rỗng hoặc chính mình. Khi pause, đăng ký/cấp mới bị chặn; đọc và thu hồi vẫn hoạt động.

## Interface và tổ chức code

| Thành phần | Vị trí |
| --- | --- |
| Contract/test | `packages/hardhat/contracts/WorkRegistry.sol`, `packages/hardhat/test` |
| Deploy và seed | `packages/hardhat/deploy`, `packages/hardhat/scripts/seed_demo.ts` |
| Route nghiệp vụ | `packages/nextjs/app/works` (gồm `register`, `verify`, `seals`, `groups/[id]`), `packages/nextjs/app/my` (gồm `profile`), `packages/nextjs/app/licenses/[id]` |
| Component nghiệp vụ | `packages/nextjs/components/works`, `packages/nextjs/components/licenses` |
| Hook nghiệp vụ | `packages/nextjs/hooks/works`, `packages/nextjs/hooks/licenses` |
| File/hash và quy tắc thuần | `packages/nextjs/utils` |
| ABI tự sinh | `packages/nextjs/contracts/deployedContracts.ts` |
| API hồ sơ, SIWE, điều khoản | packages/nextjs/app/api/copyright và packages/nextjs/services/copyright |
| Schema, migration và seed | packages/nextjs/db |

`works(hash)` trả `(registrant, registeredAt, title, description, workType)`; ví rỗng là chưa có bản ghi. `Image=0`, `Audio=1`, `Document=2`, `Video=3` (`SUPPORTS_VIDEO = true`). Tên 1–256 byte UTF-8, mô tả 0–2048 byte UTF-8.

`licenses(id)` trả `(fileHash, licensor, licensee, grantedAt, expiresAt, revoked)`. Mã bắt đầu từ 1. `latestLicenseId(hash, licensee)` trả mã mới nhất; dùng `isLicenseValid(id)` để kiểm tra hiệu lực. Timestamp là Unix **giây**, đọc bằng bigint; giao diện dùng giờ Việt Nam và thời gian blockchain, không dùng riêng đồng hồ máy để xác định hiệu lực.

Không sửa ABI thủ công. Khi đổi contract, deploy lại. Giữ Debug/Block Explorer và Scaffold hooks; contract mẫu YourContract được dọn khỏi phần nghiệp vụ. Chi tiết quy ước và luồng dữ liệu: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Kiểm tra chất lượng

```sh
yarn test
yarn hardhat:check-types
yarn next:check-types
yarn lint
yarn next:build
```

`yarn test` chạy test contract và quy tắc frontend, gồm liên kết chia sẻ và mã giấy phép. Có thể chạy riêng `yarn hardhat:test`, `yarn test:frontend` hoặc test file gốc `yarn test:files`. Test contract không cần giữ node local mở. Test thời gian dùng công cụ Hardhat, không chờ thực tế. CI trên `main`, `ngyn_branch`, `phong_branch`, nhánh `codex/**` và PR vào main/ngyn_branch/phong_branch cài dependency theo lockfile, test, chờ RPC, deploy/seed, migrate PostgreSQL service, kiểm tra kiểu, lint, build và chạy `test:copyright` trên app production local. `scripts/wait-for-service.mjs` giới hạn thời gian chờ RPC/API; log hai dịch vụ được in nếu CI lỗi.

Kết quả chạy thực tế và phạm vi kiểm chứng: [docs/VERIFICATION.md](docs/VERIFICATION.md).

Chạy `yarn test:copyright` trên app, Hardhat và PostgreSQL local dành riêng cho kiểm thử. Lệnh ký bằng ví Hardhat mẫu, cập nhật hồ sơ của các ví này và tạo giao dịch kiểm thử. Xem [bộ bàn giao](docs/HANDOFF_NGYN.md) để chuẩn bị demo 5–7 phút.

## Xử lý lỗi

- Tắt Hardhat làm mất dữ liệu. Khởi động lại cần deploy lại và tạo dữ liệu mẫu; ABI/địa chỉ được sinh tự động.
- Nếu RPC/contract không đọc được, kiểm tra cổng 8545, node và deploy, rồi thử lại/tải lại trang. Không thay dữ liệu blockchain lỗi bằng dữ liệu mẫu trong UI.
- Sai nonce sau reset node: xóa dữ liệu hoạt động/nonce của tài khoản thử nghiệm local trong ví hoặc dùng tài khoản thử nghiệm mới.
- Sai mạng, hủy ký hoặc thiếu ETH: chỉnh mạng/kết nối, thử lại hoặc nhận ETH local từ faucet.
- Không phát được WAV có thể do codec trình duyệt. Vẫn có thể băm nếu file hợp lệ. Thanh trạng thái băm hiển thị tỷ lệ byte đã xử lý.
- WorkRegistry đời trước vẫn xử lý ảnh, âm thanh và PDF. Để thử MP4 mà vẫn giữ dữ liệu demo hiện tại, triển khai WorkRegistry mới trên một node Hardhat riêng.
- Khi giao dịch thành công nhưng refresh lỗi, giữ mã giao dịch và tải lại dữ liệu; không gửi lại chỉ vì chưa thấy danh sách mới.

## Mã nguồn mở và giới hạn

Kế thừa [Scaffold-ETH 2](https://github.com/scaffold-eth/scaffold-eth-2) và [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts). Giữ thông báo/giấy phép gốc trong `LICENCE`; phần tự phát triển gồm dữ liệu tác phẩm, xử lý file, quản lý giấy phép, giao diện tiếng Việt và các kiểm thử tương ứng.

Hash chỉ đối chiếu byte; sửa/nén/đổi định dạng có thể làm hash khác. Chữ ký xác thực ví giao dịch, không tự xác minh tác giả, danh tính thật, nhãn hiệu hoặc bằng sáng chế. Ghi nhận tài liệu PDF không tạo quyền sáng chế. Giấy phép không chuyển quyền sở hữu và không ngăn sao chép file ngoài hệ thống. Không có lưu file, NFT/token, thanh toán hoặc indexer trong phiên bản local này.

Phạm vi, phân công và cải tiến tiếp theo: [KE_HOACH_DU_AN.md](KE_HOACH_DU_AN.md).
