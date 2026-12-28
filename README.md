# appvp

47 ứng dụng trong một bộ: PDF, văn phòng, lịch và việc, đồ họa, kỹ thuật, tài chính, bán hàng, nhân sự, trò chơi. Không cần tài khoản, không gửi dữ liệu đi đâu.

## Ba cách dùng

| Cách | Làm gì | Hợp khi |
| --- | --- | --- |
| Cài trên Windows | Chạy `appvp-cai-dat.exe` | Muốn dùng như Office: có biểu tượng, mở và lưu thẳng file trên ổ đĩa |
| Mở ngay | Giải nén, bấm đúp `index.html` | Dùng thử, không muốn cài |
| Mở bằng link | Đưa lên GitHub Pages | Dùng trên nhiều máy |

### Cài trên Windows

Cần Windows 10 hoặc 11, 64-bit. Không cần quyền quản trị. Bản cài chưa có chữ ký số nên Windows có thể hiện bảng xanh SmartScreen: bấm **More info → Run anyway**.

Muốn bấm đúp file Word, Excel, PowerPoint, PDF là mở bằng appvp: bấm chuột phải vào file, chọn **Open with → Choose another app → appvp**, rồi chọn **Always**.

Gỡ: **Settings → Apps → appvp → Uninstall**. File trên ổ đĩa không bị ảnh hưởng.

### Gắn link tải bản cài

Trang chính và PDF Studio có nút **Tải app cho Windows**. Link nằm ở một chỗ duy nhất:

1. Đưa `appvp-cai-dat.exe` lên Google Drive, đặt chia sẻ **Bất kỳ ai có đường liên kết**, quyền **Người xem**, rồi sao chép link. Link của thư mục chứa file cũng dùng được.
2. Mở `shared/lien-ket.js`, dán link vào giữa hai dấu nháy, lưu lại.

Có bản cài mới: dùng link thư mục thì chỉ cần thay file trong thư mục; dùng link file thì chọn **Quản lý phiên bản** để thay. Link giữ nguyên.

### Đưa lên GitHub Pages

1. Tạo kho công khai tên `appvp`.
2. Đẩy toàn bộ thư mục này lên bằng GitHub Desktop hoặc `git push`.
3. Vào **Settings → Pages**, chọn **Deploy from a branch**, nhánh `main`, thư mục `/ (root)`, rồi **Save**.

## Dữ liệu nằm ở đâu

- Bản cài: file Word, Excel, PowerPoint, PDF được lưu ngay tại chỗ trên ổ đĩa. Dữ liệu của các app khác (khách hàng, ghi chú, lịch…) nằm trong `%APPDATA%\appvp`.
- Mở bằng trình duyệt: nằm trong trình duyệt, xóa dữ liệu trình duyệt là mất.

Ba cách mở không thấy dữ liệu của nhau. Bấm **File và sao lưu** ở trang chính để tải bản sao lưu và khôi phục ở nơi khác.

## Chưa có trong bản này

- Trợ lý trò chuyện, gửi email, chia sẻ, làm việc chung qua mạng.
- Ứng dụng Email, Họp video, Trò chuyện nhóm (cần máy chủ của Puter) và Quản lý tài sản (kho gốc thiếu mã nguồn).
- Giao diện tiếng Việt: mới có ở trang chính, PDF Studio và phần Đọc và sửa PDF (vài thông báo hiếm gặp còn tiếng Anh).
- Mở file Office đời cũ `.doc`, `.xls`, `.ppt`.

Nhiều ứng dụng gốc còn ghi là bản thử nghiệm (alpha). Hãy giữ bản sao của file quan trọng.

## Dựng lại từ mã nguồn

```sh
git clone https://github.com/HeyPuter/everything && cd everything
git checkout 29453aee8ca22aa6128d7eb7a5e91353de000631
patch -p1 < ../appvp/tools/everything.patch
cd src/<app> && npm ci && npm i --no-save @tesseract.js-data/vie@1.0.0      # gói sau chỉ cần cho pdf
node ../../../appvp/tools/build-app.mjs "$PWD" "$PWD/../../../appvp/apps/<app>"
```

- App PDF: trong `tools/pdf-studio` chạy `npm ci`, rồi `node build.mjs ../../apps/pdf-studio`, `node build-word.mjs ../../apps/pdf-studio <thư mục src/documents>` và `node build-office.mjs ../../apps/pdf-studio <thư mục src/pdf>`.
- Bản cài: chép `tools/desktop` ra cạnh thư mục `appvp`, đặt tên `desktop`, chạy `npm ci`, `npm run web`, `npx electron-builder --win dir --x64`, rồi `makensis cai-dat.nsi` (có đủ tham số trong đầu file).

Giấy phép: xem `GIAY-PHEP.md`.
