/* Danh sách ứng dụng của appvp. Mỗi dòng: [mã thư mục, tên, mô tả, từ khóa tìm kiếm] */
window.APPVP_GROUPS = [
  ['PDF', [
    ['pdf-studio', 'PDF', 'Đọc, sửa, ghi chú, ký; chuyển đổi Word, HTML, ảnh; gộp, tách, OCR, mật khẩu, mục lục.', 'pdf studio acrobat reader doc word html ocr scan nen ghep tach khoa watermark dau trang muc luc bookmark comment form redact sua'],
    ['signatures', 'Ký tài liệu', 'Đặt ô ký, chữ ký tay và ngày tháng lên tài liệu.', 'docusign chu ky sign'],
  ]],
  ['Văn phòng', [
    ['documents', 'Văn bản', 'Soạn thảo và mở file .docx.', 'word docs soan thao docx'],
    ['spreadsheet', 'Bảng tính', 'Hơn 510 hàm, biểu đồ, mở file .xlsx.', 'excel sheets xlsx csv cong thuc'],
    ['presentation', 'Trình chiếu', 'Làm slide và mở file .pptx.', 'powerpoint slides pptx thuyet trinh'],
    ['notes', 'Ghi chú', 'Sổ ghi chép nhiều mục, vẽ tay, chèn ảnh.', 'onenote evernote so tay'],
    ['whiteboard', 'Bảng trắng', 'Sơ đồ, giấy nhớ, sắp xếp ý tưởng.', 'miro figjam so do mindmap flowchart'],
    ['records', 'Cơ sở dữ liệu', 'Bảng dữ liệu nhiều kiểu xem, biểu mẫu nhập.', 'airtable access database'],
    ['wiki', 'Wiki', 'Trang tài liệu nội bộ liên kết với nhau.', 'notion confluence tai lieu'],
    ['survey', 'Khảo sát', 'Soạn và xem trước bảng câu hỏi.', 'google forms bieu mau phieu'],
  ]],
  ['Lịch và việc', [
    ['calendar', 'Lịch', 'Lịch ngày, tuần, tháng và sự kiện lặp lại.', 'google calendar hen'],
    ['tasks', 'Việc cần làm', 'Danh sách việc, hạn chót, việc lặp lại.', 'todo todoist'],
    ['projects', 'Dự án', 'Bảng Kanban, dòng thời gian, mốc dự án.', 'trello jira asana kanban'],
    ['contacts', 'Danh bạ', 'Lưu liên hệ, nhập và xuất .vcf.', 'dien thoai vcard'],
    ['time-tracking', 'Chấm giờ', 'Bấm giờ theo dự án và lập bảng công.', 'toggl clockify timesheet'],
  ]],
  ['Đồ họa', [
    ['photo-studio', 'Sửa ảnh', 'Lớp, vùng chọn, bộ lọc, mở file .psd.', 'photoshop anh psd'],
    ['vector-studio', 'Vẽ vector', 'Logo, biểu tượng, in ấn, xuất .svg.', 'illustrator svg logo poster'],
    ['video-studio', 'Dựng video', 'Cắt ghép, chữ, chuyển cảnh, mẫu có sẵn.', 'premiere capcut phim'],
    ['audio-studio', 'Biên tập âm thanh', 'Ghi âm, cắt, lọc ồn, nhiều đường tiếng.', 'audition audacity ghi am'],
    ['music-studio', 'Làm nhạc', 'Trống, nhạc cụ ảo, bàn trộn.', 'fl studio beat nhac'],
    ['3d', 'Dựng hình 3D', 'Tạo mẫu, vật liệu, chuyển động, kết xuất.', 'blender 3d'],
  ]],
  ['Kỹ thuật', [
    ['cad', 'Bản vẽ CAD', 'Vẽ kỹ thuật 2D, lớp, kích thước.', 'autocad dwg dxf ban ve'],
    ['building-design', 'Thiết kế nhà', 'Tường, cửa, mái, mặt bằng và mặt cắt.', 'revit bim kien truc xay dung'],
    ['parametric', 'Chi tiết cơ khí', 'Dựng khối theo kích thước, xuất để gia công.', 'solidworks fusion step stl co khi'],
    ['circuits', 'Mạch điện', 'Sơ đồ nguyên lý và mạch in.', 'kicad pcb dien tu'],
    ['api-client', 'Thử API', 'Gửi yêu cầu HTTP và lưu bộ sưu tập.', 'postman lap trinh http'],
  ]],
  ['Tài chính', [
    ['accounting', 'Kế toán', 'Sổ sách, mua bán, ngân hàng, báo cáo.', 'quickbooks misa so cai'],
    ['invoicing', 'Hóa đơn', 'Báo giá, hóa đơn bán hàng, thu tiền.', 'bao gia invoice'],
    ['expense', 'Chi phí', 'Ghi khoản chi, chứng từ, đối soát.', 'expensify chi tieu'],
    ['cap-table', 'Bảng cổ phần', 'Cổ đông, vòng gọi vốn, quyền chọn.', 'carta co phan co dong'],
  ]],
  ['Bán hàng và vận hành', [
    ['crm', 'Khách hàng (CRM)', 'Cơ hội bán hàng, liên hệ, dự báo doanh số.', 'hubspot salesforce khach'],
    ['pos', 'Bán hàng tại quầy', 'Tính tiền, sản phẩm, biên lai.', 'kiotviet square thu ngan'],
    ['inventory', 'Kho hàng', 'Tồn kho, nhập xuất, kiểm kê.', 'ton kho kiem ke'],
    ['help-desk', 'Hỗ trợ khách hàng', 'Phiếu yêu cầu và bài hướng dẫn.', 'zendesk ticket'],
    ['field-service', 'Dịch vụ tận nơi', 'Lịch thợ, báo giá, phiếu việc.', 'jobber sua chua lap dat'],
    ['fleet', 'Đội xe', 'Xe, bảo dưỡng, nhiên liệu, kiểm tra.', 'xe o to bao duong'],
    ['property-management', 'Nhà cho thuê', 'Hợp đồng thuê, thu tiền, bảo trì.', 'nha tro thue bat dong san'],
    ['childcare', 'Trường mầm non', 'Điểm danh, sinh hoạt, phụ huynh.', 'mam non diem danh tre'],
  ]],
  ['Nhân sự và pháp lý', [
    ['hiring', 'Tuyển dụng', 'Tin tuyển, ứng viên, phỏng vấn.', 'ung vien phong van'],
    ['shifts', 'Xếp ca', 'Lịch ca, đổi ca, chấm công.', 'ca lam cham cong'],
    ['contracts', 'Hợp đồng', 'Theo dõi thời hạn, gia hạn, nghĩa vụ.', 'hop dong gia han'],
    ['legal', 'Văn phòng luật', 'Vụ việc, giờ tính phí, tài liệu.', 'luat su vu viec'],
  ]],
  ['Giải trí', [
    ['chess', 'Cờ vua', 'Chơi với máy hoặc hai người.', 'co vua chess'],
    ['checkers', 'Cờ đam', 'Chơi với máy hoặc hai người.', 'dam checkers'],
    ['backgammon', 'Backgammon', 'Chơi với máy hoặc hai người.', 'co tao cao'],
    ['solitaire', 'Xếp bài', 'Klondike rút 1 hoặc 3 lá.', 'solitaire bai'],
    ['sudoku', 'Sudoku', 'Bốn mức khó, có gợi ý.', 'sudoku so'],
  ]],
];
/* Công cụ trong PDF Studio, tìm được ngay từ trang chính */
window.APPVP_PDF_TOOLS = [
  ['sua', 'Đọc và sửa PDF'], ['docx2pdf', 'Word → PDF'], ['html2pdf', 'HTML → PDF'], ['pdf2docx', 'PDF → Word'], ['pdf2xlsx', 'PDF → Excel'], ['pdf2pptx', 'PDF → PowerPoint'], ['ocr', 'OCR bản scan tiếng Việt'], ['merge', 'Gộp PDF'], ['split', 'Tách PDF'], ['compress', 'Nén PDF'],
  ['organize', 'Sắp xếp, xoay, xóa trang'], ['pdf2img', 'PDF → Ảnh'], ['img2pdf', 'Ảnh → PDF'], ['pdf2txt', 'PDF → Văn bản'], ['pdf2html', 'PDF → HTML'], ['repair', 'Sửa PDF hỏng'], ['crop', 'Cắt lề, chia đôi trang'], ['unlock', 'Mở khóa PDF'],
  ['protect', 'Đặt mật khẩu PDF'], ['wmadd', 'Đóng watermark'], ['wmremove', 'Xóa watermark'], ['bookmarks', 'Bookmark PDF'], ['headings', 'Tạo mục lục PDF'], ['template', 'Mẫu Word đánh số Chương, Điều'], ['pagenum', 'Đánh số trang'], ['meta', 'Thông tin tài liệu'],
];
