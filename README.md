# 🍄 Mario Game — Gõ Chữ Tiếng Anh & Giải Cứu Công Chúa

Ứng dụng web học gõ phím kết hợp **3.414 từ vựng tiếng Anh thông dụng (Oxford 3000)** dành cho trẻ em theo phong cách Mario, phân chia **5 cấp bậc (227 màn chơi nối tiếp, mỗi màn ~15 từ)** phủ trọn 100% từ điển với nhiệm vụ vượt chướng ngại vật, đánh bại Tiểu Boss & Boss Lâu Đài để **Giải cứu Công Chúa**.

## ✨ Tính năng nổi bật

- **Gõ tiếng Anh điều khiển Mario**: Mỗi từ tiếng Anh tương ứng một nhiệm vụ (mở khối `?`, nhảy qua ống cống, hạ quái vật, tấn công Boss Lâu Đài). Toàn bộ kho từ điển được chia đều liên tục qua 227 màn chơi (~15 từ/màn) để bé đi tuần tự qua từng màn là học hết 100% từ điển mà không bị sót từ.
- **Kho 3.414 từ vựng Oxford chia 5 cấp bậc từ Rất Dễ đến Thử Thách**:
  - **Cấp 1 (Rất Dễ — 737 từ / 49 màn)**: Thung Lũng Nấm — từ 1–4 chữ cái (`CAT`, `DOG`, `SUN`, `BOOK`...).
  - **Cấp 2 (Dễ — 553 từ / 37 màn)**: Đồi Xanh Nắng Ấm — từ 5 chữ cái (`APPLE`, `WATER`, `SMILE`...).
  - **Cấp 3 (Trung Bình — 559 từ / 37 màn)**: Hang Động Pha Lê — từ 6 chữ cái (`FRIEND`, `PLANET`, `SCHOOL`...).
  - **Cấp 4 (Khá Khó — 876 từ / 58 màn)**: Vương Quốc Trên Mây — từ 7–8 chữ cái (`RAINBOW`, `DIAMOND`, `SCIENCE`...).
  - **Cấp 5 (Thử Thách — 689 từ / 46 màn)**: Lâu Đài Rồng Lửa — từ 9+ chữ cái và cụm từ có phím Space (`ADVENTURE`, `SAVE PRINCESS`, `TAKE CARE OF`...).
- **Học tiếng Anh toàn diện & luyện nghe giọng Mỹ bản xứ**: Mỗi từ vựng hiển thị **từ loại** (`n`, `v`, `adj`...), **phiên âm IPA**, nghĩa tiếng Việt, **câu ví dụ tiếng Anh kèm dịch nghĩa tiếng Việt bên dưới** và nút loa **🔊 Nghe câu** để luyện nghe, phát âm từ bản xứ Anh - Mỹ (`-us.mp3` kết hợp giọng Natural `en-US`), bàn phím ảo gợi ý phím tiếp theo và **Từ điển Anh - Việt 3.400+ từ** có tìm kiếm, phân trang và đánh dấu từ đã thuộc.
- **Tài khoản Nickname + Mật khẩu & Bảng Xếp Hạng đa thiết bị**: Đăng ký nhanh chỉ cần Nickname và Mật khẩu (không cần email hay liên kết ngoài), tính điểm cạnh tranh theo **tốc độ gõ, chuỗi đúng liên tiếp và độ chính xác** (gõ chậm hoặc sai bị ít điểm / trừ `-15` điểm mỗi phím sai), tự động đồng bộ tiến độ 227 màn chơi qua **Neon Postgres + Vercel Serverless Functions** trên cả máy tính lẫn điện thoại và đua top **Bảng Xếp Hạng**.
- **Không cần cài đặt thư viện build frontend**: Giao diện thuần HTML5, CSS3, Canvas và JavaScript, kết hợp API `/api/*` trên Vercel (Node.js) để lưu tài khoản đồng bộ.

## 🚀 Cách đưa lên GitHub và triển khai qua Vercel

1. **Tải mã nguồn lên GitHub**:
   - Tạo repository mới trên GitHub (ví dụ: `mario-game-typing`).
   - Tải toàn bộ thư mục dự án (`index.html`, `vercel.json`, `css/`, `js/`, `README.md`) lên repository đó (bằng GitHub Web *Add file → Upload files*, GitHub Desktop hoặc `git push`).
2. **Kết nối với Vercel**:
   - Đăng nhập [Vercel](https://vercel.com) → chọn **Add New… → Project**.
   - Chọn repository `mario-game-typing` từ GitHub của bạn.
   - Phần **Framework Preset** giữ nguyên `Other` (không cần Build Command, Output Directory là `.` mặc định).
   - Nhấn **Deploy** — Vercel sẽ tự động tạo đường dẫn web app trực tuyến để các bé vào chơi ngay trên máy tính hoặc máy tính bảng.

## 🧪 Chơi thử trực tiếp trên máy

Mở trực tiếp file `index.html` bằng trình duyệt (Chrome, Edge, Safari) để chơi ngay.
