# Giấy phép và nguồn gốc

appvp đóng gói các ứng dụng của **The Everything Project**, © 2026 Puter Technologies Inc.
Nguồn: https://github.com/HeyPuter/everything, bản ghi `29453aee8ca22aa6128d7eb7a5e91353de000631` (17/12/2026).
appvp không phải sản phẩm của Puter và không được Puter bảo trợ.

## Phần mã của appvp

Trang chính, `shared/`, PDF Studio (`tools/pdf-studio`), bản cài (`tools/desktop`), bộ dựng và bộ kiểm tra: © 2026 ciro4c, giấy phép **Apache-2.0**, toàn văn trong `LICENSE`. Phông Be Vietnam Pro dùng giấy phép OFL-1.1 trong `shared/fonts`. Bản vá `tools/everything.patch` theo giấy phép của app được vá: `pdf` là AGPL-3.0, `documents` là MIT.

## PDF Studio

`apps/pdf-studio` là ứng dụng của ciro4c. Phần **Đọc và sửa** nhúng app `pdf` (AGPL-3.0). Phần **PDF → Word giữ bố cục, Excel, PowerPoint, HTML** (`office.js`) dựng từ app `pdf`, nên file đó theo AGPL-3.0. Phần **Word → PDF** (`word.js`) dựng từ app `documents` (MIT). Thư viện khác ghi trong `THIRD-PARTY.txt`.

## AGPL-3.0 (14 ứng dụng)

3d, audio-studio, building-design, cad, circuits, notes, parametric, pdf, photo-studio, presentation, spreadsheet, vector-studio, video-studio, whiteboard

Ai đưa các ứng dụng này lên mạng cho người khác dùng thì phải cho họ lấy được mã nguồn, kể cả phần đã sửa. Vì vậy hãy để kho mã công khai và giữ nguyên thư mục `tools/`.

## MIT (33 ứng dụng)

accounting, api-client, backgammon, calendar, cap-table, checkers, chess, childcare, contacts, contracts, crm, documents, expense, field-service, fleet, help-desk, hiring, inventory, invoicing, legal, music-studio, pos, projects, property-management, records, shifts, signatures, solitaire, sudoku, survey, tasks, time-tracking, wiki

## Bản cài trên máy

Bản cài dùng Electron (MIT) và Chromium; giấy phép nằm cạnh file chương trình sau khi cài.

## Những gì đã thay đổi so với bản gốc (12/2026)

- Mọi ứng dụng: bỏ mã thống kê truy cập, thay thư viện đám mây Puter bằng `shared/puter-local.js` (lưu trong trình duyệt), sửa câu chữ nói về nơi lưu dữ liệu, chuyển liên kết về bộ này. Các bước nằm trong `tools/build-app.mjs`.
- `pdf`: giao diện tiếng Việt, thêm nhận dạng chữ tiếng Việt, đọc số và ngày kiểu Việt Nam khi xuất Excel, sửa lỗi ghi file PDF sau nhận dạng, mở vào màn hình chọn file. Nhận và trả file cho PDF Studio.
- `documents`: thêm bộ xuất PDF giữ chữ thật, tắt sẵn soát chính tả tiếng Anh, sửa đường dẫn phông.
- Chi tiết hai app trên ở `tools/everything.patch`.
- Thư viện `@pdf-lib/fontkit`: vá lỗi mất chữ khi nhúng phông (`tools/pdf-studio/fontkit-fix.mjs`).
- Trong 47 ứng dụng của trang chính, `pdf` nằm bên trong PDF Studio.

Toàn văn giấy phép của từng ứng dụng nằm trong `apps/<tên>/LICENSE`, của thư viện đi kèm trong `apps/<tên>/THIRD-PARTY.txt`.
