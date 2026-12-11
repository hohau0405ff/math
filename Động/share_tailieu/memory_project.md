# 📘 EDUSHARE - NHẬT KÝ & BỘ NHỚ KIẾN TRÚC DỰ ÁN (MEMORY PROJECT)

> **File này được cập nhật liên tục theo yêu cầu của người dùng nhằm ghi nhận tiến độ, cấu trúc hệ thống, các lỗi đã khắc phục và hướng phát triển.**

---

## ⚡ 0. QUY TẮC BẮT BUỘC KHI LÀM VIỆC (MANDATORY OPERATING RULES)
1. **LUÔN XEM FILE NÀY (`memory_project.md`) TRƯỚC TIÊN:** Trước khi bắt đầu bất kỳ tác vụ nào (sửa lỗi, thêm tính năng, thay đổi cấu trúc), bắt buộc phải đọc và đối chiếu toàn bộ các đề mục trong file này để nắm vững ngữ cảnh kiến trúc, các lỗi đã giải quyết và trạng thái hiện hành.
2. **KIỂM THỬ HỒI QUY TOÀN BỘ TÍNH NĂNG SAU KHI CHẠY XONG:** Sau khi triển khai hoặc chỉnh sửa code, bắt buộc phải rà soát, kiểm thử lại toàn bộ các luồng chức năng liên quan (Chat, Diễn đàn, Nhóm, Modal, WebSocket, Drive, GeoChalk) để đảm bảo không bị đứt gãy sự kiện hay phát sinh lỗi phụ.
3. **RÀ SOÁT VÀ SỬA TRIỆT ĐỂ LOGIC CODE:** Tuyệt đối không chỉ sửa triệu chứng bề mặt. Bắt buộc phải tìm ra nguyên nhân gốc rễ (Root Cause) về logic, cú pháp JS, CSS overlay hay luồng dữ liệu backend để sửa chữa toàn diện.
4. **CẬP NHẬT LIÊN TỤC VÀO FILE NÀY:** Bất kỳ thay đổi kiến trúc, sửa lỗi hay cấu hình mới nào đều phải được ghi nhận ngay vào `memory_project.md`.

---

## 1. TỔNG QUAN HỆ THỐNG EDUSHARE
- **Mục tiêu:** Nền tảng chia sẻ tài liệu học tập, trao đổi nhóm thời gian thực (Real-time Chat), diễn đàn thảo luận (Forum Newsfeed) và tích hợp công cụ trực quan hóa hình học không gian 3D GeoChalk.
- **Kiến trúc Full-Stack:**
  - **Backend:** Python FastAPI (Uvicorn ASGI), SQLite (`edushare.db`), Native WebSocket (`/ws`), Redis Cache 7 (lưu OTP và phiên làm việc).
  - **Frontend:** Vanilla JavaScript (Clean Architecture, Mobile/Desktop Responsive, Tối ưu hóa UI/UX 0ms Latency).
  - **Lưu trữ đám mây:** Tích hợp HCDrive REST API (`drive.vn-ai.cloud`) với API Key riêng biệt, thư mục `edushare`, lưu trữ và tự động dọn dẹp định kỳ 60 ngày.
  - **Bảng vẽ hình học:** GeoChalk (`https://math.vn-ai.cloud/geochalk/geochalk.html`) tích hợp cơ chế xác thực SSO Token.

---

## 2. KIẾN TRÚC TÍCH HỢP LƯU TRỮ ĐÁM MÂY (VNAI DRIVE - HCDRIVE API)
- **Tên API & Thư mục:** `api_edu_share` | Thư mục: `edushare`.
- **Cơ chế xác thực:** Bearer Token thông qua Header `Authorization: Bearer 9d_live_...`.
- **Đặc tả Multipart/form-data RFC 7578 (`vnai_drive.py`):**
  - Phần `filesMeta` (JSON string) **bắt buộc phải đứng trước** phần tệp nhị phân `file-0`.
  - Có header định danh `Content-Type: application/json; charset=utf-8`.
  - Thuộc tính `"sizeBytes"` bắt buộc phải là dạng chuỗi (`string`, ví dụ: `"24510"`), không được dùng kiểu số nguyên để tương thích với Fastify/Busboy parser.
  - Header `Content-Disposition` của phần tệp nhị phân chỉ sử dụng tên tệp ASCII an toàn, tên tiếng Việt đầy đủ được lưu trữ trong `filesMeta`.
- **Tải tệp trực tiếp (Direct Streaming Proxy):**
  - Người dùng tải tài liệu qua endpoint backend `/api/docs/{doc_id}/download`.
  - Backend đọc stream trực tiếp từ HCDrive hoặc CDN và trả thẳng dữ liệu nhị phân về cho trình duyệt.
  - **Cam kết:** Người dùng không bao giờ bị chuyển hướng sang trang web thứ 3 hoặc giao diện quản lý drive.
- **Dọn dẹp tự động 60 ngày:**
  - Tự động xóa vĩnh viễn các tài liệu và tệp lưu trữ quá hạn 60 ngày nhằm tối ưu dung lượng đám mây.

---

## 3. TÍCH HỢP HÌNH HỌC GEOCHALK 3D / 2D
- **Đường dẫn ứng dụng:** `https://math.vn-ai.cloud/geochalk/geochalk.html`.
- **Cơ chế xác thực SSO:**
  - Khi người dùng đăng nhập tài khoản EduShare bấm mở GeoChalk, hệ thống gọi API `/api/sso/create-token` để sinh token xác thực an toàn.
  - Chuyển hướng kèm theo token và `project_id` nếu người dùng mở dự án cụ thể.
  - Nếu là khách vãng lai, cho phép mở trực tiếp GeoChalk để trải nghiệm nhanh không rào cản.

---

## 4. CÁC TÍNH NĂNG TỐI ƯU HÓA TRẢI NGHIỆM NGƯỜI DÙNG (0ms PERCEIVED LATENCY)
1. **Gửi tin nhắn tức thì (Optimistic Chat UI):**
   - Xóa trắng ô nhập liệu ngay khi nhấn Enter / Gửi.
   - Thêm tin nhắn tạm vào danh sách với huy hiệu spinner trạng thái `Đang gửi...`.
   - Khi WebSocket / HTTP xác nhận thành công, tự động thay thế bằng ID máy chủ và chuyển sang trạng thái đã gửi.
2. **Nhận tin nhắn thời gian thực hai chiều (FastAPI Native WebSockets):**
   - Đa người dùng trong phòng nhận tin nhắn đồng thời không cần tải lại trang (Zero F5).
   - Tự động kết nối lại (Auto Reconnect) khi mất kết nối mạng.
3. **Phân quyền xóa bài viết Diễn đàn:**
   - Chỉ người tạo bài viết hoặc Quản trị viên mới thấy nút "Xóa bài viết".
   - Backend kiểm tra phân quyền nghiêm ngặt, trả về mã lỗi HTTP 403 Forbidden nếu người xóa không phải tác giả.
4. **Đăng bài viết Optimistic:**
   - Bản tin tức thì hiển thị bài viết kèm huy hiệu "Đang đăng...", xóa form để người dùng tiếp tục thao tác.
5. **Chia sẻ bài viết & Deep Linking:**
   - Hỗ trợ URL tham chiếu `?postId=...`.
   - Tự động cuộn đến bài viết và kích hoạt hiệu ứng viền phát sáng Facebook (`postPulseGlow`).
6. **Đồng bộ ảnh đại diện tức thì (Zero-Latency Avatar Sync):**
   - Nén ảnh qua HTML5 Canvas xuống WebP 256x256 px (~15-25 KB).
   - Cập nhật ngay toàn bộ avatar trên giao diện (Nav rail, Chat, Post, Comment) và phát sóng sự kiện WebSocket `user_profile_updated`.

---

## 5. NHẬT KÝ SỬA LỖI & KHẮC PHỤC SỰ CỐ (DEFECT & RESOLUTION LOG)

### 📌 LỖI 1: TẤT CẢ CÁC NÚT BẤM KHÔNG PHẢN HỒI (ALL BUTTONS UNRESPONSIVE)
- **Triệu chứng:** Sau khi khởi động ứng dụng trong Docker và mở trên trình duyệt, toàn bộ nút bấm trên giao diện (nút tab Nav rail, nút mở modal, nút gửi tin nhắn, nút đăng nhập, v.v.) hoàn toàn không phản hồi khi click.
- **Nguyên nhân gốc rễ (Root Cause):**
  1. **Lỗi cú pháp JavaScript (SyntaxError):** Trong file `app.js` tại dòng 1063 xuất hiện một ký tự ngoặc nhọn đóng dư thừa `}` ngay sau hàm `openProfileModal()`. Do toàn bộ mã nguồn nằm trong hàm bao IIFE `(function () { ... })();`, ký tự thừa này đã đóng sớm IIFE, dẫn đến lỗi cú pháp phân tích `SyntaxError: Unexpected token ')'` ở cuối file. Trình duyệt dừng thực thi toàn bộ script ngay từ bước biên dịch, khiến không có bất kỳ bộ lắng nghe sự kiện (`addEventListener`) nào được đăng ký.
  2. **Lỗi kẹt lớp phủ Modal Backdrop (`z-index: 9999`):** Hàm `openModal()` gán thuộc tính inline `display: flex !important` cho phần tử modal. Tuy nhiên, logic đóng modal khi click ra ngoài backdrop hoặc ấn phím Escape trước đó chỉ gỡ bỏ class `active` mà không xóa thuộc tính inline `display: flex !important`. Điều này khiến lớp phủ backdrop toàn màn hình tiếp tục tồn tại vô hình và chặn toàn bộ sự kiện click chuột của người dùng.
- **Biện pháp khắc phục (Resolution):**
  - Xóa bỏ ký tự thừa `}` tại dòng 1063 trong `app.js`.
  - Tái cấu trúc hàm `initModals()`:
    + Cho phép toàn bộ phần tử có thuộc tính `[data-close]` kích hoạt đóng modal (thay vì chỉ `.btn-close-modal`).
    + Khi click vào vùng backdrop hoặc nhấn Escape, luôn gọi hàm `closeModal(id)` chuẩn để đồng bộ gỡ bỏ class `active` và xóa triệt để thuộc tính `display: none !important`.
  - Tái cấu trúc hàm `initApp()` theo mô hình **Khởi tạo phòng vệ (Resilient Lifecycle Initialization)**:
    + Bọc `try...catch` riêng biệt cho từng module (`Theme`, `User`, `Modals`, `Auth`, `Profile`, `Group`, `Chat`, `GeoChalk`, `Forum`, `Vault`, `Contacts`, `NavRail`, `Preview`, `ReactionBar`).
    + Đảm bảo nếu một module con gặp sự cố DOM thì toàn bộ các module và nút bấm còn lại vẫn được khởi tạo và hoạt động 100%.
  - Cập nhật số phiên bản cache-buster trong `index.html` lên `app.js?v=20261105.301` để trình duyệt xóa bộ nhớ cache cũ.

---

### 📌 LỖI 2: VNAI DRIVE UPLOAD BÁO LỖI 400 & 404
- **Triệu chứng:** Log container Docker báo lỗi `Invalid multipart request with 0 mime parts` (HTTP 400) hoặc `Cannot POST /api/api/v1/uploads` (HTTP 404).
- **Nguyên nhân:**
  - Header multipart thiếu định dạng MIME `Content-Type: application/json; charset=utf-8` ở phần `filesMeta`.
  - Trường `"sizeBytes"` trong metadata gửi kiểu số nguyên thay vì chuỗi (`string`).
  - Đường dẫn endpoint bị lặp `/api`.
- **Biện pháp khắc phục:** Chuẩn hóa payload nhị phân trong `vnai_drive.py`, ép kiểu `sizeBytes: str(len(file_bytes))` và chuẩn hóa danh sách candidate URLs.

---

### 📌 LỖI 3: CẢNH BÁO CLEAN 60 NGÀY BÁO LỖI HTTP 404
- **Triệu chứng:** Backend ghi log cảnh báo `[60-Day Drive Clean Warn]: HTTP Error 404: Not Found`.
- **Nguyên nhân:** Biến môi trường `.env` chứa URL Google Apps Script mẫu `AKfycb_sample_test`.
- **Biện pháp khắc phục:** Trong `main.py`, tự động kiểm tra và bỏ qua gọi Web App nếu URL chứa chuỗi mẫu `AKfycb_sample_test`.

---

### 📌 LỖI 4: ROUTE FAVICON BÁO LỖI 404
- **Triệu chứng:** Log hiển thị `GET /favicon.ico 404 Not Found`.
- **Biện pháp khắc phục:** Đã thêm route `@app.get("/favicon.ico")` trong `main.py` trả về `Response(status_code=204)`.

---

### 📌 LỖI 5: DOCKER COMPOSE OBSOLETE VERSION ATTRIBUTE
- **Triệu chứng:** Cảnh báo `the attribute version is obsolete` khi khởi chạy docker-compose.
- **Biện pháp khắc phục:** Đã loại bỏ dòng `version: '3.8'` trong `docker-compose.yml`.

---

### 📌 LỖI 6: QUERY PARAMETERS TRÊN ĐƯỜNG DẪN TỆP CỤC BỘ GÂY KHÔNG TẢI ĐƯỢC CSS/JS
- **Triệu chứng:** Khi mở trực tiếp trang HTML, giao diện bị vỡ layout, các modal hiển thị thô sơ dạng văn bản dọc Times New Roman.
- **Nguyên nhân:** Thẻ `<link rel="stylesheet" href="style.css?v=...">` và `<script src="app.js?v=...">` chứa ký tự query string `?v=...`. Trình duyệt Chromium trên hệ điều hành Windows khi xử lý đường dẫn tệp cục bộ (`file:///`) coi toàn bộ chuỗi có dấu `?` là tên tệp thực tế trên ổ đĩa, dẫn đến lỗi không tìm thấy tệp do ký tự `?` không hợp lệ trên hệ thống tệp NTFS.
- **Biện pháp khắc phục:** Chuẩn hóa đường dẫn thành `href="style.css"` và `src="app.js"`, đảm bảo tương thích 100% trên cả máy chủ web HTTP (cổng 5500) lẫn chế độ xem tệp cục bộ.

---

### 📌 LỖI 7: PHÒNG VỆ CHẶN HIỂN THỊ TRÀN CỦA 14 MODAL BACKDROP
- **Triệu chứng:** Nếu tệp CSS bị trễ trong quá trình tải hoặc mạng chập chờn, các phần tử modal popup xuất hiện tràn ra giữa màn hình và có thể vô tình chặn sự kiện click chuột.
- **Nguyên nhân:** Các thẻ `<div class="modal-backdrop">` trong `index.html` trước đó phụ thuộc 100% vào CSS selector `.modal-backdrop { display: none; }` mà không có thuộc tính inline style phòng ngự.
- **Biện pháp khắc phục:** Bổ sung trực tiếp thuộc tính `style="display: none;"` cho toàn bộ 14 modal backdrop trong `index.html`. Khi mở modal, hàm `openModal()` sẽ kích hoạt `display: flex !important` và khi đóng sẽ chuyển về `display: none !important`, triệt tiêu hoàn toàn nguy cơ kẹt lớp phủ vô hình.

---

### 📌 LỖI 8: TIN NHẮN ĐỐI PHƯƠNG KHÔNG TỰ ĐỘNG HIỂN THỊ NẾU KHÔNG LÀM MỚI TRANG (F5 HOẶC CTRL + F5)
- **Triệu chứng:** Khi hai tài khoản nhắn tin với nhau, người nhận không thấy tin nhắn mới tự động hiện lên mà bắt buộc phải tải lại trang hoặc nhấn **Ctrl + F5** (Hard Reload) thì tin nhắn mới xuất hiện.
- **Nguyên nhân cốt lõi:**
  1. *Trình duyệt lưu tệp tĩnh vào Disk Cache do thiếu HTTP Header (Nguyên nhân phải bấm Ctrl + F5):* Trình duyệt Chrome/Edge tự động cache file `app.js` và `style.css` vì server FastAPI trước đó không gửi chỉ thị `Cache-Control: no-cache, no-store`. Khi người dùng mở trang bình thường hoặc F5 nhẹ, trình duyệt vẫn chạy mã JS cũ từ Disk Cache; chỉ khi nhấn **Ctrl + F5** thì trình duyệt mới chịu bỏ qua cache để nạp lại mã mới. Đồng thời các request API `fetch()` GET messages bị dính cache trình duyệt.
  2. *Backend phát sóng WebSocket chưa bao quát (Bỏ sót phòng cộng đồng & Dead Sockets):* Endpoint POST tin nhắn ban đầu phát sóng rời rạc. Phòng chat cộng đồng (`room_community`) trong database chỉ có Admin trong `members_json`, dẫn tới các thành viên khác nếu không đứng trực tiếp trong phòng tại thời điểm đó sẽ bị bỏ sót hoàn toàn. Các socket bị ngắt kết nối (dead sockets) không được dọn dẹp sạch sẽ dẫn đến nghẽn luồng phát sóng.
  3. *Frontend mất định danh khi đăng nhập & Hàng đợi gửi tin:* Khi người dùng 1-click login hoặc chuyển đổi tài khoản, WebSocket ban đầu ở vai trò Khách (Guest) không được đóng và tái tạo với email mới. Các gói tin gửi khi socket đang ở trạng thái `CONNECTING` bị rơi rụng do thiếu hàng đợi (queue).
  4. *Chu kỳ Polling dự phòng quá dài (2.5s - 5s):* Gây cảm giác có độ trễ lớn khi WebSocket gặp biến động mạng.
- **Biện pháp khắc phục triệt để (Zero-F5 & No-Ctrl-F5 Real-time Architecture):**
  1. *Triệt tiêu hoàn toàn Browser Cache (Chống dính Ctrl + F5):*
     - Bổ sung FastAPI HTTP Middleware `add_no_cache_headers` trong `main.py`: Ép toàn bộ các tệp `.js`, `.css`, `.html`, `.json` và tất cả route `/api/*` phải có header `Cache-Control: no-cache, no-store, must-revalidate, max-age=0`, `Pragma: no-cache`, `Expires: 0`.
     - Bổ sung Cache-Buster query param `?v=2026.1` trực tiếp vào `<link>` và `<script>` trong `index.html`.
     - Thêm tham số `{ cache: 'no-store' }` vào tất cả các lời gọi `fetch()` trong hàm `apiCall()` của `app.js`.
  2. *Cơ chế gom socket hợp nhất Backend (`broadcast_chat_message`):*
     - Xây dựng hàm `ws_manager.broadcast_chat_message()` trong `main.py` tự động tổng hợp danh sách socket mục tiêu (`target_sockets = set()`):
       + Tất cả socket đang mở trực tiếp phòng chat đó (`room_connections[room_id]`).
       + Tất cả socket của toàn bộ thành viên trong phòng (`user_connections[email]`).
       + Nếu là phòng cộng đồng (`room_community` hoặc `room.type == 'community'`): phát sóng tới **100% người dùng đang online** (`all_connections`).
     - Tự động gom và dọn dẹp các socket ngắt kết nối (`dead sockets`) ngay trong luồng phát sóng.
  3. *Tái tạo kết nối WebSocket & Hàng đợi gửi tin an toàn:*
     - Trong hàm `saveCurrentUser()` (`app.js`), ngay khi tài khoản được lưu, tự động đóng kết nối WebSocket cũ và khởi tạo lại kết nối mới mang theo `user_email` trong handshake URL.
     - Xây dựng `wsSendQueue`: Bất kỳ gói tin nào gửi qua `sendWsMessage()` khi socket chưa `OPEN` sẽ được đưa vào hàng đợi và tự động xả sạch ngay khi sự kiện `onopen` kích hoạt.
     - Bọc khối `try ... catch` toàn cục cho `handleWebSocketMessage` để ngăn ngừa mọi lỗi runtime ngắt luồng hiển thị tin nhắn.
  4. *Tăng tốc độ đồng bộ thời gian thực tầng 2 (1.5s Active Room Sync & Focus Gap Reconciliation):*
     - Tăng tốc `startActiveRoomSync()` từ 2.5s lên **1.5 giây** cho phòng chat đang mở.
     - Bắt sự kiện `window.onfocus` và `document.visibilitychange` để bù đắp tin nhắn ngay tức khắc khi chuyển tab.
     - Cơ chế Idempotent DOM Check `#msg-row-${msg.id}` ngăn ngừa 100% việc nhân đôi tin nhắn giữa WebSocket và Polling. Chuẩn hóa `room.last_message` thành object an toàn để sidebar luôn cập nhật mượt mà.

---

## 6. DANH SÁCH FILE CỐT LÕI CỦA DỰ ÁN
| Tên File | Vai trò |
|---|---|
| `app.js` | Toàn bộ logic giao diện, WebSocket client, xử lý sự kiện DOM, Optimistic UI |
| `index.html` | Cấu trúc giao diện EduShare, các modal popup, navigation rail, chat và forum |
| `style.css` | Hệ thống stylesheet giao diện, 3 chủ đề theme, hoạt ảnh animation, responsive |
| `main.py` | Máy chủ FastAPI, SQLite ORM, WebSocket Manager, REST API, SSO Token, Background tasks |
| `vnai_drive.py` | Module tích hợp lưu trữ đám mây drive.vn-ai.cloud (HCDrive REST API) |
| `docker-compose.yml` | Cấu hình dịch vụ Docker (FastAPI Web + Redis Alpine) |
| `memory_project.md` | Tài liệu theo dõi tiến độ, kiến trúc và nhật ký lỗi dự án |

---

## 7. HƯỚNG DẪN KHỞI CHẠY VÀ QUY TRÌNH KIỂM THỬ HỒI QUY (VERIFICATION CHECKLIST)
- **Lệnh khởi chạy Docker:**
  ```bash
  docker compose up -d --build
  ```
- **Địa chỉ truy cập ứng dụng:** `http://localhost:5500` (hoặc mở trực tiếp `index.html` trong chế độ phát triển).
- **Quy trình kiểm thử 6 bước toàn diện:**
  1. **Kiểm tra Navigation Rail:** Bấm chuyển đổi giữa các tab (Chat, Diễn đàn, Kho tài liệu, Danh bạ, Bảng vẽ GeoChalk). Xác nhận tất cả tab chuyển đổi mượt mà, không giật lag.
  2. **Kiểm tra Hệ thống Modal & Backdrop:** Mở modal Đăng nhập (`modal-auth`), modal Theme (`modal-theme-chooser`), modal Hồ sơ (`modal-profile`). Kiểm tra đóng modal bằng nút X, bấm ra ngoài backdrop và phím Escape. Xác nhận không còn tình trạng kẹt lớp phủ trong suốt `z-index: 9999`.
  3. **Kiểm tra Xác thực & 1-Click Login:** Sử dụng tài khoản mẫu để đăng nhập tức thì. Kiểm tra cập nhật UI người dùng và giải phóng các chức năng bị khóa của khách.
  4. **Kiểm tra Chat Optimistic & WebSocket:** Gửi tin nhắn văn bản và tệp tài liệu. Xác nhận tin nhắn hiển thị ngay với trạng thái đang gửi (0ms) và được cập nhật ID từ server qua kết nối WebSocket song công.
  5. **Kiểm tra Bảng tin Diễn đàn & Quyền xóa bài:** Đăng bài viết mới, thích bài viết, bình luận. Xác nhận nút xóa bài chỉ hiển thị với chính tác giả.
  6. **Kiểm tra Đồng bộ Avatar & Theme:** Đổi màu giao diện (Sáng / Tối / Bảng phấn) và đổi ảnh đại diện. Xác nhận cập nhật tức thì trên toàn bộ các khung hiển thị.
  7. **Kiểm tra Nhận tin nhắn Real-time (Zero-F5 Sync):** Mở hai phiên hoặc tab trình duyệt độc lập. Khi tài khoản A gửi tin nhắn, tài khoản B ở tab còn lại phải lập tức hiển thị tin nhắn mới mà không cần người dùng thao tác F5 hay tải lại trang. Chuyển tab qua lại kiểm tra tính năng Focus Gap Reconciliation tự động bù đắp tin nhắn.

---

## 8. NHẬT KÝ KIỂM THỬ THỰC TẾ (AUTOMATED VERIFICATION LOGS)
- **Thời gian thực hiện:** Ngày 17/11/2026.
- **Công cụ kiểm thử:** Kịch bản kiểm thử tự động `test_realtime.py` và trình duyệt Google Chrome thực tế (cửa sổ thông thường + cửa sổ ẩn danh Incognito).
- **Kết quả xác minh:**
  1. *Kiểm tra HTTP Headers chống Disk Cache:*
     - Tuyến `/`, `/index.html`, `/app.js`, `/style.css`, `/api/*` đều trả về `Cache-Control: no-cache, no-store, must-revalidate, max-age=0`, `Pragma: no-cache`, `Expires: 0`. Trình duyệt không thể lưu cache cũ.
  2. *Kiểm thử gửi tin nhắn 2 chiều thời gian thực (Zero-F5 Real-time Messaging):*
     - Tài khoản thực tế User A (`hotranminhky0405@gmail.com` - Admin Trung Hậu) gửi tin nhắn -> User B (`hohau951842@gmail.com` - Hồ Trần Trung Hậu) nhận tức thì sau **204.6ms** qua kết nối WebSocket song công, không cần F5 hoặc Ctrl + F5.
     - User B gửi tin nhắn phản hồi -> User A nhận tức thì sau **171.8ms** qua WebSocket và tự động render ngay lập tức vào DOM.
     - User A thực hiện thu hồi tin nhắn -> User B nhận sự kiện `message_recalled` tức thì và giao diện chuyển ngay sang trạng thái "Tin nhắn đã được thu hồi".
  3. *Kiểm tra giao diện thực tế:* Đã khởi chạy 2 phiên trình duyệt Chrome trên màn hình và chụp ảnh thực tế (`screenshot_edushare.png`). Mọi tin nhắn trao đổi 2 chiều và trạng thái thu hồi được định dạng chuẩn xác 100%. Sidebar phòng chat tự động nhảy trích đoạn tin nhắn mới nhất `Chào anh Hậu, em nhận...` kèm thời gian thực 22:18.

---

## 9. KHẮC PHỤC TRIỆT ĐỂ LỖI ĐÈ LỚP GIAO DIỆN KHI THU HẸP CỬA SỔ (ZERO-OVERLAP RESPONSIVE ARCHITECTURE)
- **Tình trạng lỗi (Người dùng phản ánh kèm ảnh):**
  - Khi co hẹp hoặc thu nhỏ cửa sổ trình duyệt về kích thước trung bình hoặc nhỏ, thanh sidebar danh sách hội thoại (`.sidebar-column`) bị nhảy sang `position: absolute`, trôi nổi đè lên trên khung chat (`.main-viewport`), che khuất một nửa nội dung tin nhắn và tạo nên bố cục lỗi chồng chéo chữ.
- **Nguyên nhân kỹ thuật:**
  - Breakpoint cũ `@media (max-width: 900px)` gán `.sidebar-column { position: absolute; left: var(--nav-width); width: calc(100vw - var(--nav-width)); max-width: 360px; }`. Khi người dùng co dãn cửa sổ trên máy tính (trong dải 769px - 900px), sidebar nhảy khỏi luồng hiển thị flex tự nhiên và đè lên khung chat mà không có cơ chế ẩn khung chat bên dưới.
- **Giải pháp khắc phục triệt để (Kiến trúc phân lập Zero-Overlap):**
  1. *Desktop & Cửa sổ thu hẹp vừa (>= 769px):*
     - Đưa `.sidebar-column` và `.main-viewport` vào luồng flex song song đồng cấp (`position: relative; display: flex`), triệt tiêu hoàn toàn `position: absolute`.
     - Tối ưu chiều rộng sidebar từ 330px xuống 270px trên dải 769px - 1024px để chừa trên 450px cho khung chat thoải mái hiển thị tin nhắn.
  2. *Mobile & Cửa sổ siêu hẹp (<= 768px):*
     - Áp dụng nguyên lý Single-Column Navigation (Chế độ đơn cột độc lập):
       - Khi xem danh sách hội thoại (`.sidebar-column:not(.sidebar-mobile-hidden)`): Sidebar mở bung toàn màn hình và ẩn hoàn toàn khung chat (`~ .main-viewport { display: none !important; }`).
       - Khi chọn một phòng chat (`.sidebar-column.sidebar-mobile-hidden`): Ẩn hoàn toàn sidebar (`display: none !important;`) và mở bung khung chat toàn màn hình kèm nút quay lại `btn-mobile-back`.
  3. *Tự động đồng bộ hóa trên `app.js`:*
     - Cập nhật ngưỡng chuyển trạng thái từ 900px sang 768px tại `selectRoom()` và `switchMainTab()`.
     - Bổ sung trình lắng nghe sự kiện `window.addEventListener('resize')` tự động tháo bỏ `sidebar-mobile-hidden` khi người dùng kéo giãn cửa sổ > 768px để hiển thị song song ngay lập tức, và tự động thu gọn drawer thông tin khi màn hình nhỏ.
- **Kết quả:** Triệt tiêu 100% hiện tượng đè lớp (overlay bug), giao diện mượt mà và trực quan ở mọi độ phân giải (từ màn hình lớn 4K, laptop, cửa sổ snap nửa màn hình 850px đến điện thoại 375px).
- **Hình ảnh xác minh thực tế:**
  - `screenshot_medium_850.png`: Kiểm chứng cửa sổ thu nhỏ 850px hiển thị 2 cột song song hoàn hảo, sidebar 270px và khung chat 530px+, không còn đè lớp.
  - `screenshot_desktop_1200.png`: Kiểm chứng cửa sổ đầy đủ 1200px hiển thị thanh thoát, thoáng đãng.
  - `screenshot_mobile_500.png`: Kiểm chứng màn hình di động 500px hiển thị đơn cột độc lập, đầy đủ nút quay lại và navigation rail bên dưới.
  - Kiểm thử tự động `test_realtime.py` trong Docker đạt 100% tỷ lệ thành công (gửi/nhận 2 chiều, thu hồi tin nhắn, bảo vệ cache HTTP).

---

## 10. HOÀN THIỆN DOCKER, MÁY CHỦ VÀ DỌN DẸP TỆP THỪA (CLEANUP & PRODUCTION PACKAGING)
- **Rà soát và dọn dẹp các tệp thừa (Chỉ xóa phần thừa, bảo toàn 100% phần đang chạy):**
  - Đã xóa `server.js` và `server.py`: Đây là hai bản thử nghiệm server độc lập cũ từ đầu tháng 11 trước khi hệ thống chuyển hẳn sang máy chủ chuẩn FastAPI (`main.py`). Không còn bất kỳ tiến trình nào sử dụng.
  - Đã xóa thư mục `scratch/`: Thư mục chứa hơn 70 script vá lỗi và kiểm tra tạm thời trong các đợt phát triển trước đó.
- **Hoàn thiện cấu hình Docker & Môi trường:**
  - Cập nhật [requirements.txt](requirements.txt): Bổ sung `websockets>=12.0` và `httpx>=0.27.0` để hỗ trợ kiểm thử tự động nội bộ trong container và các tác vụ mạng không đồng bộ.
  - Cập nhật [.dockerignore](.dockerignore): Loại trừ `scratch/`, các tệp ảnh `*.png`, `*.jpg` và cache để tối ưu kích thước build context từ 56MB xuống siêu nhẹ, tăng tốc độ đóng gói container Docker.
  - Tái xây dựng image và khởi chạy thành công qua `docker compose up -d --build`:
    + `edushare-redis`: Redis 7 Alpine chạy cổng 6379 lưu trữ OTP và phiên làm việc.
    + `edushare-fastapi`: FastAPI + Uvicorn ASGI chạy cổng 5500, kết nối Redis và SQLite mượt mà.
- **Kiểm thử xác minh sau đóng gói:**
  - Chạy kịch bản `test_realtime.py` bên trong container `edushare-fastapi`:
    + Kiểm tra HTTP Cache Headers: 100% tệp tĩnh và API có header `no-cache, no-store`.
    + Kiểm tra Real-time 2 chiều: User A (`hotranminhky0405@gmail.com`) và User B (`hohau951842@gmail.com`) nhận tin nhắn trong **158.5ms - 200.4ms**, thu hồi tin nhắn tức thì.

---

## 11. KHẮC PHỤC TOÀN DIỆN 8 LỖ HỔNG AN NINH THÔNG TIN TRỌNG YẾU (SECURITY HARDENING COMPLETED)
- **Thời gian hoàn thành:** 22/11/2026.
- **Chi tiết khắc phục từng lỗ hổng:**
  1. **Lỗ hổng 1 - Lưu trữ mật khẩu dạng văn bản thuần (Plain Text Password Storage):**
     - Đã nâng cấp thuật toán băm mật khẩu chuẩn công nghiệp: `PBKDF2-HMAC-SHA256` với `100.000` vòng lặp, salt ngẫu nhiên 16 bytes (`secrets.token_hex(16)`).
     - Áp dụng so sánh chuỗi thời gian hằng số `hmac.compare_digest` triệt tiêu Timing Attack.
     - Triển khai cơ chế Zero-Downtime Migration: Người dùng cũ đăng nhập bằng mật khẩu plain-text ban đầu sẽ được hệ thống tự động băm và lưu đè dạng `pbkdf2_sha256$100000$...` mà không làm gián đoạn trải nghiệm người dùng.
     - Cập nhật các API `api_register_user`, `api_reset_password` băm mật khẩu chuẩn hóa và mở rộng cột `DBUser.password` lên `String(256)`.
  2. **Lỗ hổng 2 - Lộ toàn bộ CSDL SQLite và file cấu hình qua Static Files:**
     - Thiết lập lớp phòng thủ đa tầng (Defense-in-Depth):
       + *Tầng Middleware:* `block_sensitive_files_middleware` chặn và trả về HTTP 404 cho mọi truy vấn chứa đuôi tệp `.db`, `.sqlite`, `.env`, `.py`, `.yml`, `.yaml`, `.git`, `edushare.db`, `Dockerfile`.
       + *Tầng Application:* Thay thế `StaticFiles` bằng `SecureStaticFiles` kế thừa từ Starlette: Áp dụng Whitelist nghiêm ngặt chỉ phục vụ các đuôi tệp web tĩnh an toàn (`.html`, `.css`, `.js`, `.png`, `.jpg`, `.pdf`, `.json`...). Mọi tệp không có đuôi mở rộng hoặc nằm ngoài whitelist đều bị từ chối 404.
       + *Tầng Reverse Proxy:* Khuyến nghị luật Nginx `location ~* \.(db|sqlite|env|py|...)$ { deny all; return 404; }`.
  3. **Lỗ hổng 3 - Khách hàng tự kiểm soát mã xác thực OTP (Client-Side OTP Injection):**
     - Loại bỏ hoàn toàn trường `otp` khỏi schema nhận vào `SendOtpRequest`.
     - Chuyển 100% quyền sinh OTP về phía máy chủ bằng CSPRNG chuẩn an ninh: `secrets.randbelow(900000) + 100000` tạo mã 6 chữ số ngẫu nhiên không thể đoán trước và lưu trữ với TTL 600s trên Redis Cache.
     - Xóa bỏ việc sinh `Math.floor(...)` và trường `otp` phía client tại `app.js`.
  4. **Lỗ hổng 4 - Lỗ hổng kiểm soát phân quyền (BOLA / IDOR) trên các thao tác Xóa/Sửa:**
     - Tích hợp hàm xác thực phiên tập trung `get_auth_user(request, db)` thông qua Bearer Token `edt_<uuid>_<timestamp>` lưu trong Redis.
     - Kiểm soát phân quyền chặt chẽ trên 4 API trọng yếu:
       + `PUT /api/users/profile`: Chỉ chính chủ tài khoản hoặc Quản trị viên hệ thống (`is_system_admin`) mới được phép chỉnh sửa.
       + `DELETE /api/rooms/{room_id}`: Chỉ duy nhất Trưởng nhóm (`leader`) hoặc Super Admin mới được xóa vĩnh viễn nhóm.
       + `DELETE /api/posts/{post_id}`: Chỉ tác giả bài viết (`post.author_id` / `post.author_email`) hoặc Super Admin mới có quyền xóa.
       + `DELETE /api/docs/{doc_id}`: Chỉ người tải lên (`uploader_email`), Trưởng nhóm của phòng chứa tài liệu hoặc Super Admin mới có quyền xóa.
  5. **Lỗ hổng 5 - Stored XSS khi xem trước tài liệu tải lên:**
     - Bổ sung hàm kiểm duyệt MIME và đuôi tệp `is_safe_for_inline()`: Các tệp có khả năng chứa script (HTML, HTM, SVG, XML, JS, XHTML, SHTML...) tuyệt đối bị chặn xem `inline`, bắt buộc ép tải về dạng tệp đính kèm nhị phân (`Content-Disposition: attachment; filename="..."`, `media_type: application/octet-stream`).
     - Bổ sung header an ninh `X-Content-Type-Options: nosniff` vào 100% phản hồi tải và xem trước tệp để triệt tiêu hành vi MIME Sniffing của trình duyệt.
  6. **Lỗ hổng 6 - SSRF và bỏ qua xác thực SSL trong GeoChalk PHP Backend (`api.php`):**
     - Bổ sung bộ lọc Whitelist Hostname cho `$customAuthUrl`: Chỉ cho phép kết nối đến các domain/host đáng tin cậy (`edushare.vn-ai.cloud`, `math.vn-ai.cloud`, `localhost`, `127.0.0.1`, `192.168.1.240` hoặc đuôi `.vn-ai.cloud`). Từ chối và bỏ qua mọi URL khác.
     - Bật xác thực SSL nghiêm ngặt cho cURL: `CURLOPT_SSL_VERIFYPEER => true`, `CURLOPT_SSL_VERIFYHOST => 2` cho các domain/host công khai.
  7. **Lỗ hổng 7 - Cấu hình CORS Wildcard kết hợp `allow_credentials=True`:**
     - Loại bỏ `allow_origins=["*"]`.
     - Thay thế bằng danh sách `ALLOWED_ORIGINS` tin cậy (đọc từ biến môi trường hoặc mặc định: `https://edushare.vn-ai.cloud`, `https://math.vn-ai.cloud`, `http://localhost:5500`, `http://127.0.0.1:5500`, `http://localhost:8080`, `http://127.0.0.1:8080`).
  8. **Lỗ hổng 8 - Lộ cổng Redis 6379 công khai và mật khẩu SMTP trong Docker:**
     - Thu hẹp cổng Redis lắng nghe: Đổi `ports: - "6379:6379"` thành `ports: - "127.0.0.1:6379:6379"`.
     - Chuyển `SMTP_PASS` và các cấu hình nhạy cảm sang `.env`, nạp qua `env_file: - .env` trong `docker-compose.yml`.
     - Loại bỏ `SMTP_PASS` và `SMTP_USER` hardcode khỏi `Dockerfile`.
     - Bổ sung `*.db`, `*.sqlite`, `*.sqlite3` và `.env` vào [.gitignore](.gitignore).
- **Kết quả kiểm thử tự động toàn diện (`test_security.py` & `test_realtime.py`):**
  - Đạt 100% tỷ lệ thành công trên tất cả các phép thử an ninh thông tin và các tính năng nghiệp vụ.
  - Hệ thống real-time WebSocket, gửi nhận tin nhắn 2 chiều, thu hồi tin nhắn, tải/xem tài liệu hoạt động mượt mà và an toàn tuyệt đối.

---

## 12. TỐI ƯU TỐC ĐỘ UPLOAD NHỊ PHÂN (`MULTIPART/FORM-DATA`) & ĐỒNG BỘ ĐÁM MÂY BẤT ĐỒNG BỘ (`BACKGROUNDTASKS` + `HTTPX`)
- **Thời gian hoàn thành:** 02/12/2026.
- **Vấn đề trước tối ưu:**
  - Frontend (`app.js`) dùng `FileReader.readAsDataURL()` mã hóa tệp sang Base64 nhúng vào JSON (tăng ~33% dung lượng, tốn CPU trình duyệt).
  - Backend (`main.py`) tại `send_message`, `create_post`, `save_document` giải mã Base64 rồi gọi `upload_to_vnai_drive()` đồng bộ (blocking) qua `urllib.request`, chờ upload xong lên `drive.vn-ai.cloud` mới trả phản hồi cho client.
- **Kiến trúc tối ưu đã triển khai:**
  1. **Upload nhị phân thuần (`multipart/form-data`) không qua Base64:**
     - **Backend (`main.py`):** Bổ sung endpoint `POST /api/docs/upload` (`upload_document_multipart`) nhận `UploadFile = File(...)` và ghi trực tiếp từng chunk 1MB xuống `uploads/` qua `_save_upload_file_to_disk()`; đồng thời cập nhật `POST /api/docs`, `POST /api/rooms/{room_id}/messages`, `POST /api/posts` hỗ trợ cả `multipart/form-data` lẫn JSON tham chiếu `doc_id` và JSON cũ (`file_base64`) để tương thích ngược hoàn toàn.
     - **Frontend (`app.js`, `index.html`, `style.css`):** Thay thế `FileReader.readAsDataURL()` tại Chat (`#chat-file-input`, `#chat-image-input`, `#chat-clipboard-paste`), Diễn đàn (`#forum-file-input`) và Kho tài liệu (`#vault-file-input`) bằng hàm `uploadFileMultipart()` dùng `FormData` + `XMLHttpRequest` hiển thị thanh % tiến trình upload thực tế; dùng `URL.createObjectURL(file)` cho preview ảnh tức thì; cập nhật toàn bộ lưới ảnh Drawer/Modal/Preview hỗ trợ `drive_url` / `/api/docs/{doc_id}/download` không phụ thuộc `file_base64`.
  2. **Đẩy Cloud Drive bất đồng bộ ở nền (`BackgroundTasks`):**
     - Ngay khi ghi tệp xuống `uploads/` và commit `DBDocument` vào `edushare.db`, API trả về ngay `drive_url: /api/docs/{doc_id}/download` và broadcast WebSocket tức thì.
     - Tác vụ `bg_sync_doc_to_vnai_drive()` chạy trong `BackgroundTasks`: upload tệp lên `drive.vn-ai.cloud`, cập nhật `vnai_file_id`, `vnai_provider_file_id`, `drive_file_id` vào `DBDocument` (và `attachment_json` của `DBMessage`/`DBPost`), commit SQLite trước rồi mới xóa tệp tạm trong `uploads/` (kèm kiểm tra chống tệp mồ côi nếu bản ghi đã bị xóa/thu hồi trong lúc đang đẩy).
     - Endpoint `GET /api/docs/{doc_id}/download` (`download_doc`) chuyển sang `async def`, ưu tiên phục vụ tức thì từ `uploads/` nếu tệp chưa đẩy xong, tự làm mới bản ghi (`db.refresh`) nếu tác vụ nền vừa commit, và tải bất đồng bộ qua `fetch_file_binary_async()` khi đã có `vnai_file_id`. Bổ sung `import urllib.parse` cho `make_file_path_response`.
  3. **Chuyển `vnai_drive.py` sang non-blocking `httpx`:**
     - Thay thế `urllib.request` bằng `httpx.AsyncClient` (cho luồng `async` / `BackgroundTasks`) và `httpx.Client` (cho worker nền đồng bộ).
     - Bổ sung `_ASYNC_UPLOAD_SEM` (`asyncio.Semaphore(1)`) và retry backoff (tối đa 4 lần) để tránh lỗi HTTP 400 nhất thời khi gửi nhiều tệp liên tiếp tới `drive.vn-ai.cloud`.
     - Siết chặt `_is_valid_cdn_payload()` để chặn phản hồi HTML trang đăng nhập Google Drive (`text/html`, `<!doctype html`) bị nhận nhầm thành tệp nhị phân.
- **Kết quả kiểm thử thực tế:**
  - **Upload & tải tức thì (`uploads/`) + đồng bộ nền `drive.vn-ai.cloud`:**
    + Chat PNG (~22.5 KB): Upload `201.7ms`, Send Msg `296.2ms`, tải ngay từ `uploads/` khớp SHA-256, đồng bộ xong `vnai_file_id` và dọn sạch `uploads/`.
    + Chat PDF lớn (2.5 MB): Upload `151.4ms`, Send Msg `180.0ms`, tải ngay khớp SHA-256, đồng bộ xong `vnai_file_id` và dọn sạch `uploads/`.
    + Diễn đàn DOCX (~251 KB): Upload `182.7ms`, tải ngay khớp SHA-256, đồng bộ xong `vnai_file_id` và dọn sạch `uploads/`.
    + Kho tài liệu PDF (`POST /api/docs` multipart, 180 KB): Upload `250.2ms`, tải ngay khớp SHA-256, đồng bộ xong `vnai_file_id` và dọn sạch `uploads/`.
    + Tương thích ngược JSON `file_base64`: Trả về sau `147.8ms` (non-blocking), đồng bộ nền thành công.
    + Kiểm tra bảo mật XSS `.html?inline=true`: Ép `Content-Disposition: attachment` + `X-Content-Type-Options: nosniff`.
    + Lưu ý về tải lại từ `drive.vn-ai.cloud` sau khi xóa `uploads/`: API Key `9d_live_...` hiện tại trên môi trường `.env` chỉ có scope `files:upload` (trả `401 AUTH_INVALID_TOKEN` ở `GET /api/files/{id}/download`) và tệp trên Google Drive ở chế độ riêng tư, do đó luồng proxy tải sau sync (`fetch_file_binary_async`) được xác minh qua kiểm thử mock song song với kiểm tra bản ghi thực trên `edushare.db`.
  - **Kiểm thử hồi quy (`test_realtime.py` & `test_security.py`):** Đạt 100% trên toàn bộ kịch bản WebSocket 2 chiều, chống cache HTTP và 8 hạng mục bảo mật.

---

### 13. TỐI ƯU GIAO DIỆN DESKTOP/MOBILE, KHÓA XOAY PORTRAIT & QUẢN LÝ BÀI ĐĂNG HỒ SƠ
- **Tối ưu bố cục đồng bộ Laptop/Desktop & Mobile (`index.html`, `style.css`, `app.js`):**
  1. **Gộp thanh tìm kiếm và các nút chức năng vào 1 hàng (`.sidebar-header`):**
     - Đưa `.search-box` (`flex: 1; min-width: 0`) cùng hàng ngang với 3 nút icon (`+` tạo nhóm, khóa tham gia bằng mã, thêm bạn bè kích thước cố định `34x34px` trên Desktop / `32x32px` trên Mobile) nhằm tiết kiệm chiều dọc hiển thị hội thoại.
  2. **Thay khung tài khoản cồng kềnh bằng Avatar tròn gọn trên thanh điều hướng:**
     - Loại bỏ `#current-user-status-card` ở cuối sidebar cả Desktop và Mobile.
     - Di chuyển `#nav-user-avatar-wrap` vào `.nav-rail-bottom` ngay giữa nút cuối của `.nav-rail-main` (GeoChalk) và `#btn-theme-toggle`, giữ nút đăng xuất `#btn-logout-quick` / `#btn-nav-auth` ở cuối thanh.
     - Bấm Avatar tròn mở `#modal-profile`. Trong `applyTheme()` ở `app.js`, chuẩn hóa tên theme (`light`/`dark`/`chalkboard` -> `theme-*`) để tránh mất lớp CSS theme.
  3. **Sửa lỗi nút "Đăng bài" trên Diễn Đàn (`#btn-submit-post`):**
     - Đồng bộ chiều cao `36px`, `white-space: nowrap`, `flex-shrink: 0` cho `.btn-attach-tool`, `.subject-dropdown` (`#forum-post-subject`) và `#btn-submit-post` trên một hàng cân đối, không tràn lề phải trên màn hình hẹp Mobile (`390px`).
- **Hành vi riêng cho Mobile (`app.js`, `style.css`, `index.html`, `manifest.json`):**
  - **Tự động ẩn thanh điều hướng dưới cùng khi vào Chat (`syncMobileBottomBarVisibility`):** Khi `window.innerWidth <= 768`, đang ở tab `chat` và mở chi tiết phòng chat (`.sidebar-mobile-hidden`), `.app-container` được gắn lớp `.mobile-in-chat` để ẩn `#nav-rail` và mở rộng chiều cao khung chat ra `100dvh`; bấm Quay lại (`#btn-back-to-sidebar`) hoặc chuyển tab sẽ tự động khôi phục thanh điều hướng.
  - **Khóa hướng dọc Portrait Lock (`manifest.json`, `initMobilePortraitLock`, `#mobile-landscape-lock-overlay`):** Bổ sung `<link rel="manifest" href="manifest.json">` với `"orientation": "portrait"`, gọi `screen.orientation.lock('portrait')` nếu trình duyệt hỗ trợ và bật lớp phủ cảnh báo xoay dọc khi thiết bị di động ở chế độ ngang; không áp dụng trên Laptop/Desktop và kiểm tra điều kiện thiết bị di động (`(pointer: coarse) || Mobile UA` kết hợp kích thước màn hình nhỏ `<= 640px`).
- **Quản lý bài viết trong Hồ sơ cá nhân (`main.py`, `index.html`, `style.css`, `app.js`):**
  - **Backend (`main.py`):** Bổ sung query `author_email` / `author_id` vào `GET /api/posts`, thêm schema `UpdatePostRequest` và endpoint `PUT` / `PATCH /api/posts/{post_id}` xác thực JWT (`get_auth_user`), kiểm tra đúng tác giả (hoặc admin hệ thống) và phát broadcast sự kiện WebSocket `post_updated`.
  - **Frontend (`index.html`, `style.css`, `app.js`):** Nâng cấp `#modal-profile` (`.modal-profile-card`) với khu vực `Bài viết của bạn (N)` (`#profile-my-posts-list`), cho phép xem lại (chuyển sang Diễn Đàn và cuộn/nháy nổi bật tới bài), chỉnh sửa nội dung/chủ đề trực tiếp (`PUT /api/posts/{post_id}`), hoặc xóa bài (`DELETE /api/posts/{post_id}`), đồng bộ tức thì cả state lẫn thẻ bài ngoài Diễn Đàn qua `applyPostUpdateToStateAndForum()` và WebSocket.
- **Kết quả kiểm thử sau chỉnh sửa (trên container cô lập cổng `5505`):**
  - Cú pháp: `node --check app.js` và `python -m py_compile main.py` đạt 100%.
  - Kiểm thử API & Chrome CDP UI (Desktop `1280x800`, Profile Modal tạo/sửa/xóa bài, Mobile Portrait `390x844` danh sách/vào chat ẩn thanh dưới/back khôi phục/Diễn đàn nút Đăng bài, Mobile Landscape `844x390` kích hoạt overlay khóa xoay): Đạt 100% và đã đối chiếu trực quan bằng ảnh chụp màn hình.
  - Kiểm thử hồi quy `test_realtime.py` và `test_security.py`: Đạt 100% sau bản sửa cuối cùng.

---

### 14. CHUYỂN ĐỔI CSDL SANG MARIADB 11 & RÀ SOÁT SỬA LỖI LOGIC / XSS / ĐỒNG BỘ REALTIME
- **Thời gian hoàn thành:** 02/12/2026.
- **Thay thế SQLite bằng MariaDB 11:**
  1. **Hạ tầng Docker & Cấu hình (`docker-compose.yml`, `requirements.txt`, `.env`, `.env.example`):**
     - Bổ sung dịch vụ `mariadb` (`mariadb:11`, container `edushare-mariadb`, volume bền vững `mariadb_data`, bind `127.0.0.1:3306:3306`, `--character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci`, `healthcheck` sẵn sàng trước khi `web` khởi động).
     - Bổ sung `pymysql>=1.1.0` và `cryptography>=42.0.0` vào `requirements.txt`.
     - Cấu hình `DATABASE_URL=mysql+pymysql://edushare:...@mariadb:3306/edushare?charset=utf8mb4` trong `docker-compose.yml` và `.env.example`.
  2. **Tầng ORM & Di trú tự động (`main.py`):**
     - Hỗ trợ kết nối MariaDB/MySQL qua SQLAlchemy với `pool_pre_ping=True`, `pool_recycle=1800`, `pool_size=10`, `max_overflow=20`, kiểu `LongText = Text().with_variant(LONGTEXT, "mysql", "mariadb")` cho các cột JSON/Base64 lớn.
     - Thêm `wait_for_db()` tự chờ MariaDB khởi tạo, `ensure_schema_migrations()` tương thích đa dialect (`INFORMATION_SCHEMA.COLUMNS` trên MariaDB, `PRAGMA` trên SQLite), và hàm `migrate_sqlite_to_mariadb(db)` tự động di trú toàn bộ dữ liệu cũ từ `edushare.db` khi MariaDB còn trống (`4 users, 4 rooms, 171 messages, 22 docs, 2 friendships, 6 posts`).
     - Loại bỏ lời gọi `init_db()` dư thừa ở cấp module (chỉ chạy trong `@app.on_event("startup")`), sửa `SEED_MESSAGES[0]` dùng `attachment_json` hợp lệ, và cập nhật `/api/health` kiểm tra kết nối DB thực (`SELECT 1`).
- **Rà soát và sửa triệt để lỗi logic, bảo mật XSS và đồng bộ (`vnai_drive.py`, `main.py`, `app.js`, `test_security.py`):**
  1. **Backend (`vnai_drive.py`, `main.py`):**
     - Thay `_ASYNC_UPLOAD_SEM` toàn cục trong `vnai_drive.py` bằng `_get_async_upload_sem()` theo từng event loop (`weakref.WeakKeyDictionary`) tránh lỗi cross-loop `RuntimeError`.
     - Siết chặt các endpoint: chuẩn hóa `email` trong `update_user_profile`, kiểm tra chặn/rời nhóm trong `send_message`, cho phép thành viên/leader xóa tài liệu đúng quyền trong `delete_doc`, kiểm tra quyền khi cập nhật/xóa bài viết, bảo vệ `pin_room_message`, thu hồi tin nhắn tự đồng bộ gỡ ghim (`pinned_message_ids`, `pinned_message_id`) và phát sự kiện WebSocket `pin_updated`, tránh lưu trùng dữ liệu nhạy cảm.
  2. **Frontend (`app.js`):**
     - Tách riêng `STORAGE_KEYS.DRIVE_WEBAPP_URL` và `STORAGE_KEYS.DRIVE_URL`, xóa bỏ đoạn xóa nhầm cấu hình Drive khi khởi động.
     - Thêm `AppState.openCommentPostIds` để giữ nguyên khung bình luận đang mở sau khi `loadPosts()` làm mới DOM.
     - Bổ sung bộ lọc/escape an toàn (`escapeHtml`, `escapeAttrJs`, `safeHttpUrl`, `safeMediaUrl`) trên toàn bộ điểm render danh sách phòng, tin nhắn, hộp thoại chia sẻ, popup `@mention`, reaction, hồ sơ, drawer nhóm, diễn đàn, kho tài liệu và danh bạ nhằm triệt tiêu Stored/DOM XSS; sửa truyền thiếu tham số `doc_id` thứ 5 khi gọi `previewDoc(...)`.
     - Sửa `applyTheme()` xóa sạch cả 3 lớp `theme-*`, sửa `.onclick` trên nút đăng nhập `updateUserUI()`, xóa sinh OTP giả lập phía client (`Math.floor`), lưu `access_token` khi đăng ký, sửa `syncUserAvatarAcrossUI()` cập nhật `#chat-header-avatar` và `#chat-title`, sửa `closeToolbars()`, `copyTextToClipboard()`, `openCreateGroupWithFriend(null)`, truyền `user_email` khi ghim tin nhắn.
     - Chuẩn hóa `handleWebSocketMessage` & `syncActiveRoomMessages`: đối chiếu tin nhắn tạm theo cả nội dung lẫn `attachment`, xóa đúng `.doc-attachment-card, .chat-img-bubble-wrap, .geochalk-attachment-card` khi thu hồi và cập nhật lại `checkPinnedMessageBanner()`, xử lý sự kiện `pin_updated`.
  3. **Kiểm thử & Xác minh sau chuyển đổi:**
     - Cập nhật `test_security.py` kết nối trực tiếp MariaDB bằng `pymysql`.
     - Chạy kiểm thử trong container `edushare-fastapi`:
       + `python -m py_compile main.py vnai_drive.py` & `node -c app.js`: đạt 100%.
       + `/api/health`: `database: "MariaDB (SQLAlchemy)"`, `database_connected: true`, `cache: "Redis"`.
       + `test_security.py` (7/7 bài test bảo mật) & `test_realtime.py` (Cache headers + WebSocket 2 chiều 11.8ms - 20.5ms + thu hồi): đạt 100%.
       + Kiểm thử CRUD API toàn diện (tạo/nhắn/ghim/bỏ ghim/reaction/thu hồi/xóa phòng, bài viết/comment/like/xóa, upload/download/XSS `.html?inline=true`/xóa tài liệu) & kiểm thử trực tiếp trên trình duyệt (đăng nhập, chuyển tab Chat/Diễn đàn/Danh bạ, đổi theme Sáng/Tối/Bảng phấn, gửi tin nhắn WebSocket): đạt 100%.

---

### 34. THANH CÔNG CỤ CHAT KIỂU ZALO (ĐẦY ĐỦ)
- **Thời gian:** 05/12/2026.
- **Các nút trên composer (trái → phải):** Emoji · Ảnh · Đính kèm · Danh thiếp · Chụp/cắt (dropdown) · Định dạng · Tin nhắn nhanh · STK · Thêm (…).
- **Chi tiết:**
  - Emoji: chèn vào textarea tại con trỏ.
  - Ảnh: `accept=image/*` gửi ngay + preview inline.
  - Danh thiếp: gửi `attachment.type=contact_card` (của tôi / bạn bè) — thẻ có Nhắn tin + Sao chép email.
  - Chụp: menu “Chụp màn hình/cửa sổ” hoặc “Chọn ảnh có sẵn để cắt gửi” (seed vào `ScreenshotCapture`).
  - Định dạng: đậm `** **`, nghiêng `* *`, mã `` ` ` ``, trích dẫn `> ` — bubble render nhẹ (không HTML thô).
  - Tin nhắn nhanh: localStorage theo email, quản lý thêm/xóa, gửi thẳng.
  - STK / họp / GeoChalk giữ như cũ; menu Thêm mở họp hoặc GeoChalk.
- **File:** popup helpers trong `modals.jsx`; composer + MessageList trong `App.jsx`; CSS `.cmp-pop*`, `.contact-card-msg`.

### 33. NÚT CHỤP MÀN HÌNH TRONG CHAT
- **Thời gian:** 05/12/2026.
- **UI:** icon kéo cắt (`fa-scissors`) trên `composer-tools` cạnh đính kèm / STK.
- **Luồng:** `getDisplayMedia` → lấy 1 frame PNG → overlay chọn vùng (kéo chuột) → **Gửi vùng chọn** / **Gửi toàn bộ** / **Chụp lại** / Huỷ → upload ảnh qua `sendMessage` + `_rawFile` như tệp thường.
- **Chat:** tin ảnh hiện inline (`.msg-image`) qua `local_preview_url` hoặc `/api/docs/{id}/download?inline=1`.
- **File:** `ScreenshotCapture` trong `modals.jsx`; CSS `.ss-*`; không hỗ trợ trên trình duyệt thiếu `getDisplayMedia` (điện thoại một số máy) → toast báo rõ.
- **Lưu ý:** trình duyệt hiện hộp thoại chọn cửa sổ/tab/màn hình (bảo mật OS); không tự chụp được mà không có bước chọn này.

### 32. GỬI NHANH SỐ TÀI KHOẢN (STK) TRONG CHAT
- **Thời gian:** 05/12/2026.
- **Mô tả:** Nút thẻ tín dụng trên thanh công cụ composer → popup “Gửi nhanh số tài khoản” (danh sách STK đã lưu + badge Mặc định + link Quản lý) kiểu Zalo; tin nhắn gửi dạng attachment `type: bank_account` với thẻ đẹp + nút Sao chép STK.
- **Backend:** bảng `bank_accounts` (`DBBankAccount`); API auth bắt buộc:
  - `GET/POST /api/bank-accounts`
  - `PUT/DELETE /api/bank-accounts/{id}`
  - `POST /api/bank-accounts/{id}/default`
  - Validate STK 6–32 chữ số; tối đa 20 STK/user; chỉ chủ sở hữu thao tác được.
- **Frontend:** `BankQuickSend`, `BankAccountsManageModal`, `BankLogo` trong `modals.jsx`; composer + `MessageList` trong `App.jsx`; preview sidebar `STK …`; CSS popup tối + thẻ xanh đậm.
- **Kiểm thử:** `BANK_API_OK` (login → CRUD → gửi message attachment → cleanup); build `index-EfJJh2U7.js`.

### 34. F5 / MẤT MẠNG KHI GỌI 1-1 BỊ KẾT THÚC NGAY
- **Thời gian:** 05/12/2026.
- **Root cause:** F5 xóa state React → không `meet_join` lại; bên kia nhận `meet_peer_left` rồi grace 12s gọi `leaveMeeting` → gửi `call_end` → cuộc gọi chết hẳn.
- **Fix:**
  1. Lưu phiên họp/gọi vào `sessionStorage` (`edushare_active_meet`, TTL 10 phút); F5 khôi phục và `meet_join` lại cùng `callId`/meeting id.
  2. Grace chờ đối phương vào lại tăng **45s**; hiện banner “Đang chờ vào lại…”.
  3. Hết grace / mất peer → `leaveMeeting({ peerGone: true })` **không** gửi `call_end` (chỉ đóng UI local). Chỉ nút **Kết thúc** mới gửi `call_end`.

### 33. PHÂN BIỆT GỌI THƯỜNG (1-1) VÀ HỌP NHÓM
- **Thời gian:** 05/12/2026.
- **Logic sẵn có:** Chat **direct** → `startCall` (đổ chuông `call_invite`, `meeting.callId`); chat **nhóm** → `openRoomMeeting` (phòng cố định theo room, không chuông, card “Tham gia”).
- **Làm rõ UI:**
  - Nút chat: “Gọi thoại/video 1-1” vs “Họp nhóm”.
  - Overlay đổ chuông: badge “Cuộc gọi riêng”.
  - Trong phòng: brand `EduShare Call` / `EduShare Meet` + pill xanh dương “Gọi … 1-1” hoặc xanh lá “Họp nhóm”; đếm `n/2` khi gọi; nút “Kết thúc” vs “Rời họp”; chỉ họp nhóm mới có nút copy link mời.
  - Card tin nhắn nhóm: “Vào họp nhóm · vào tự do”.

### 32. SHARE TOÀN MÀN HÌNH TRÔNG KHÔNG FULL
- **Thời gian:** 05/12/2026.
- **Root cause:** Khi mình trình chiếu, UI luôn hiện placeholder “Bạn đang trình chiếu” (không stream) → stage trống/không full. Share “Toàn bộ màn hình” còn ghi cả cửa sổ họp → bên xem thấy gương nhỏ. Độ phân giải đôi khi bị scale xuống.
- **Fix:**
  1. Share **Cửa sổ/Tab**: hiện preview stream full trên stage (caption + nút Dừng).
  2. Share **Toàn màn hình** (`displaySurface=monitor`): không preview gương; stage = lưới người khác full + banner “Bạn đang trình chiếu toàn màn hình”; cảnh báo nên chọn Cửa sổ/Tab.
  3. Remote xem share: stage lớn hơn (filmstrip 140px), `object-fit: contain` full khung; `applyConstraints` 1920×1080 + sender `scaleResolutionDownBy=1` / bitrate ~3.5Mbps.
- **Lưu ý:** Toàn màn hình luôn gồm cửa sổ họp — không thể “exclude” bằng API. Muốn người xem thấy nội dung full rõ: chọn **Cửa sổ** hoặc **Tab**.

### 31. GỐC RỄ THẬT CỦA "HỌP KHÔNG CÓ TIẾNG / KHÔNG THẤY HÌNH" (ĐÃ KIỂM THỬ E2E 2 TRÌNH DUYỆT)
- **Thời gian:** 05/12/2026.
- **Bug 1 — `attachTrackToMap` nhận ref thay vì Map:** mọi lời gọi truyền `audioStreamsRef`/`cameraStreamsRef`/`screenStreamsRef` (object ref) nhưng hàm gọi `map.get()` → `TypeError: e.get is not a function` trong `pc.ontrack` → **mọi track remote bị bỏ**: WebRTC vẫn `connected`, `inbound-rtp` vẫn nhận bytes, nhưng không có `<audio>` nào và tile remote `no-video`. Sửa: hàm nhận `mapRef` và dùng `mapRef.current`.
- **Bug 2 — `VideoView` vòng lặp nạp lại:** `apply()` gán lại `el.srcObject = stream` (cùng reference) mỗi lần `loadedmetadata`/`mute`/`unmute` → phần tử nạp lại → bắn lại `loadedmetadata` → lặp vô hạn, `videoWidth = 0`, **cả camera của mình cũng đen**. Sửa: chỉ gán khi stream đổi; `loadedmetadata`/`unmute` chỉ `play()`; chỉ `addtrack` mới nạp lại 1 lần.
- **coturn:** bỏ `--denied-peer-ip` dải private (log `peer IP 192.168.1.240 / 172.22.x denied` làm relay giữa máy cùng LAN/cùng host thất bại), thay bằng `--no-tcp-relay` (chỉ relay UDP → không mở TCP được vào MariaDB/Redis).
- **Kiểm thử E2E:** `tests/e2e_meet.js` (Playwright + Chrome hệ thống, camera/mic giả, 2 context khách vào `/?meet=`). Chạy: cài `playwright` ở thư mục tạm (`npm i playwright`), `node tests/e2e_meet.js`; `RELAY=1` ép chỉ dùng TURN; `STEPS=1` thử tắt/bật cam, tắt mic, trình chiếu, dừng chiếu. Kết quả: host→host và relay→relay đều nghe được (`<audio>` track `live`) và thấy hình (remote 640×360, self 1280×720); tắt cam → `no-video`, bật lại → có hình; tắt mic → badge mic; trình chiếu → stage 1920px + caption; dừng chiếu → về lưới.

### 30. USER TRONG HỌP KHÔNG TRUYỀN ĐƯỢC ÂM THANH/HÌNH ẢNH (THIẾU TURN + KHÔNG BÁO TRẠNG THÁI)
- **Thời gian:** 05/12/2026.
- **Root cause:** Web public (`edushare.vn-ai.cloud`) nhưng `/api/meet/config` chỉ có STUN Google. Signaling (`/ws`) vẫn thông nên chat trong họp chạy, nhưng media P2P **không thể nối** khi 2 người ở 2 mạng khác nhau sau NAT chặt / 4G CGNAT → không tiếng, không hình, và UI im lặng không báo gì. Không có relay TURN thì không sửa được bằng code client.
- **Đã sửa:**
  1. `main.py` `/api/meet/config`: hỗ trợ `MEET_TURN_URLS` (nhiều URL, dấu phẩy) + `MEET_TURN_SECRET` (coturn `use-auth-secret`, credential HMAC-SHA1 tạm 12h); vẫn giữ `MEET_TURN_URL`/`MEET_TURN_USER`/`MEET_TURN_PASS` cho TURN thuê ngoài.
  2. `docker-compose.yml`: dịch vụ `turn` (coturn 4.6) dưới profile `turn` — không chạy mặc định; bật bằng `docker compose --profile turn up -d` sau khi đặt `TURN_EXTERNAL_IP`, `MEET_TURN_SECRET`, `MEET_TURN_URLS` trong `.env` và forward router 3478 TCP/UDP + 49160-49200 UDP. **Không dùng `${VAR:?}`** trong compose: biến bắt buộc làm hỏng mọi lệnh compose kể cả khi profile tắt.
  3. `App.jsx`: tải lại `/api/meet/config` mỗi lần vào họp (credential TURN có hạn).
  4. `meet.jsx`: theo dõi `pc.connectionState` từng peer → badge "Đang kết nối…" / "Không kết nối được" trên tile; `disconnected` >5s hoặc `failed` → `restartIce` (bên impolite gửi offer iceRestart); báo lỗi tiếng Việt nói rõ thiếu TURN khi chưa cấu hình.
- **Kiểm thử:** build `index-DZABXSRz.js`; `docker compose config` OK khi profile tắt; test credential TURN (`TURN_CONFIG_OK`).
- **Đã triển khai coturn:** `.env` có `TURN_EXTERNAL_IP=116.100.219.192` (IP public), `MEET_TURN_SECRET` (ngẫu nhiên), `MEET_TURN_URLS` udp+tcp; chạy `docker compose --profile turn up -d` (đổi `.env` phải `up -d` để recreate `web`, `restart` không nạp lại env). Máy LAN `192.168.1.240`.
- **Kết quả đo (relay-only trong trình duyệt):** qua `192.168.1.240:3478` → cấp relay `116.100.219.192:491xx` OK; qua IP public → `701 Failed to establish connection` ⇒ **router chưa forward** 3478 TCP/UDP + 49160-49200 UDP về `192.168.1.240` (hoặc router không hỗ trợ hairpin NAT — cần kiểm từ mạng ngoài, vd 4G). Nếu nhà mạng dùng CGNAT thì không forward được → phải thuê TURN ngoài.

### 29. REVIEW LẦN 2 LOGIC HỘI HỌP
- **Thời gian:** 05/12/2026.
- **Đã sửa:**
  1. **`main.py` `meet_join` cho giả danh:** trước đây `peer_id` có `@` sẽ **ghi đè** `current_email` của socket → vào họp/đá thiết bị dưới email người khác và nhận cả tin nhắn cá nhân của họ. Nay socket đã gắn email thì `peer_id` phải trùng (khác → `meet_error`); chỉ gán email khi socket chưa có. `current_email` từ query được chuẩn hóa `strip().lower()`.
  2. **Gọi 1-1 không tự kết thúc khi đối phương rời/mất kết nối:** `meet_peer_left` khi phòng `callId` trống → đợi `CALL_PEER_GRACE_MS` (12s, phòng trường hợp WS reconnect rồi join lại) rồi `onClose()`; `meet_peer_joined` huỷ timer; dọn timer khi unmount.
  3. **Trình bày trên thiết bị không có `getDisplayMedia`** (điện thoại) → báo lỗi tiếng Việt rõ ràng thay vì TypeError.
  4. **Bấm Ghi lại 2 lần nhanh** tạo 2 MediaRecorder → guard `recStartingRef`.
- **Kiểm thử:** Test WS trong container (chặn giả danh, join hợp lệ, khách không email join, peer_joined/peer_left) → `MEET_TESTS_PASSED`; build `index-D8_pr7Ca.js`. Lưu ý: server trong container chạy cổng **5500**, mã phòng phải khớp `MEETING_ID_RE` (≥4 ký tự).

### 28. REVIEW CODE & FIX TOÀN DIỆN LOGIC HỘI HỌP (WebRTC + MeetingHub)
- **Thời gian:** 05/12/2026.
- **Các lỗi gốc rễ phát hiện & đã sửa:**
  1. **`main.py` (`MeetingHub.relay_rtc`) nuốt 100% `meet_state`:** Client gửi `to: '*'` nhưng backend kiểm tra `room.get(target)` **trước** nhánh `meet_state` → `return` ngay → toàn bộ trạng thái mic/cam/share/`screen_track_id`/giơ tay/ghi hình chưa từng đến peer khác. Đã đảo `meet_state` lên trước lookup target, lưu `screen_track_id`/`screen_stream_id` vào `meta` (trả cho người vào sau qua `_peer_list`, xóa khi `sharing=false`), nhận `muted`/`cam_off` ban đầu lúc `meet_join`, lặp qua `list(...)` an toàn.
  2. **`App.jsx` mất gói ICE/offer do React state batching:** `setMeetSignal` bằng `useState` ghi đè các gói `rtc_ice`/`rtc_offer` đến dồn dập trong 1 frame → thay bằng callback ref `meetListenerRef` gọi trực tiếp đồng bộ từ `ws.onmessage` + bắn `_ws_open` khi WS mở/reconnect để tự `meet_join` lại.
  3. **`meet.jsx` thiếu ICE queue & Perfect Negotiation:** Thêm `pendingIceRef` (flush ngay sau `setRemoteDescription`), `signalChainRef` chạy tuần tự per-peer, rollback khi collision ở polite peer, `pendingOfferRef` tự renegotiate khi `signalingState` về `stable`, và `restartIce` khi ICE `failed`.
  4. **Tách biệt stream audio/camera/screen:** `audioStreamsRef`, `cameraStreamsRef`, `screenStreamsRef` riêng → audio không bao giờ bị video ghi đè; `<RemoteAudio>` nghe `addtrack`/`unmute` và không tắt loa theo `p.muted` của signaling; share gửi cả `screen_stream_id` (SDP msid) lẫn `screen_track_id`.
  5. **Fallback `getUserMedia` + `toggleMic`/`toggleCam` + ghi hình động:** Thiếu cam/cam bận tự lùi sang micro hoặc chỉ nghe/xem (vẫn vào phòng họp bình thường); bật lại mic/cam tự `replaceTrack` hoặc `addTrack`+renegotiate; `startRecording` đồng bộ động nguồn video/audio mới trong lúc ghi.
- **Kiểm thử:** Test WS thực tế 3 peer (`ALL_MEETING_HUB_TESTS_PASSED`) + build `index-DPBN3WHg.js` + `/api/meet/config` OK.

### 27. SỬA GỌI/SHARE CAM KHÔNG THẤY HÌNH
- **Thời gian:** 05/12/2026.
- **Root cause:** Heuristic `camHasVideo` gắn nhầm track camera vào `screenStreams`; VideoView không refresh khi `MediaStream` cùng reference; tile CSS `min-height:0` có thể cao 0px.
- **Fix:** Chỉ coi screen khi `displaySurface` / `contentHint` / `screen_track_id`; ưu tiên `ev.streams[0]`; VideoView theo dõi addtrack + signature; CSS tile absolute fill.

### 26. SỬA GỌI/HỌP KHÔNG CÓ TIẾNG
- **Thời gian:** 05/12/2026.
- **Root cause:** (1) Truyền `peer.muted` (trạng thái micro đối phương) vào `video.muted` → tắt luôn phát tiếng; (2) Autoplay Chrome chặn video có audio; (3) `play()` fail bị nuốt.
- **Fix:** Video luôn muted; phát remote bằng `<audio class="meet-remote-audio">`; sync `el.muted` qua DOM; `unlockAudio` khi chạm toolbar; getUserMedia audio có echoCancellation.

### 25. UX/UI PHÒNG HỌP GIỐNG GOOGLE MEET
- **Thời gian:** 05/12/2026.
- **UI:** nền `#202124`, top bar mỏng (tiêu đề + đồng hồ), dock điều khiển nổi xám `#3c4043` + nhãn, nút rời dạng pill đỏ, tile bo 8px + mic badge, filmstrip **bên phải** khi trình chiếu, panel chat/people **trắng** kiểu Meet, font Roboto trong `.meeting-layer`.

### 24. GHI BUỔI HỌP (RECORD)
- **Thời gian:** 05/12/2026.
- **Cách làm:** Ghi phía client (`MediaRecorder`) — ghép canvas 1280×720 (ưu tiên màn hình trình chiếu + filmstrip) + trộn audio local/remote → tải file `.webm` về máy khi dừng.
- **UI:** nút REC trên toolbar, banner đỏ + đồng hồ, báo cho phòng qua `meet_state.recording`.
- **Lưu ý:** không lưu server (mesh WebRTC); mỗi người tự ghi trên thiết bị mình.

### 23. BỔ SUNG TÍNH NĂNG KIỂU GOOGLE MEET
- **Thời gian:** 05/12/2026.
- **Đã có:** WebRTC mesh, stage trình chiếu full, filmstrip, share cửa sổ/tab.
- **Thêm:**
  - **Chat trong họp** (`meet_chat`) — panel cạnh, tin hệ thống vào/rời.
  - **Giơ tay** (`meet_state.hand_raised` + badge ✋).
  - **Reaction** nổi (`meet_reaction`: 👍👏❤️😂🎉😮).
  - **Danh sách người tham gia** + trạng thái mic/cam/share/hand.
  - **Ghim video** (nhấp đúp tile / chọn trong danh sách) → spotlight.
  - **Đồng hồ cuộc họp** trên thanh tiêu đề; sao chép link mời.
- **Backend:** `MeetingHub.room_event` + relay `hand_raised` trong `meet_state`.

### 22. SỬA CHIA SẺ MÀN HÌNH KIỂU GOOGLE MEET
- **Thời gian:** 05/12/2026.
- **Lỗi 1:** Share chỉ mình xem được — `replaceTrack`/preview local; thiếu renegotiate.
- **Lỗi 2 (không full / gương):** Share “Toàn bộ màn hình” gồm cả cửa sổ họp → mirror; UI còn lưới 2 cột thay vì stage full; track screen bị gắn nhầm camera.
- **Fix:**
  - `addTrack` + renegotiate; `screen_track_id` qua `meet_state`.
  - Stage full + filmstrip; **người chiếu không xem live mirror** (placeholder “Bạn đang trình chiếu”).
  - `getDisplayMedia`: `selfBrowserSurface:'exclude'`, ưu tiên cửa sổ/tab.

### 21. GOM HỘI HỌP VÀO MÃ NGUỒN WEB CHÍNH (WebRTC, bỏ Jitsi rời)
- **Thời gian:** 05/12/2026.
- **Vấn đề:** Họp phụ thuộc stack Jitsi Docker riêng (cổng 8000, 4 container) — mã nguồn rời, iframe hay lỗi HTTP/LAN, External API ép https.
- **Giải pháp:** Hội họp/gọi nằm trong cùng FastAPI + React:
  - `MeetingHub` trong `main.py`: `meet_join` / `meet_leave` / `rtc_offer` / `rtc_answer` / `rtc_ice` / `meet_state` qua `/ws`.
  - `frontend/src/meet.jsx`: UI họp WebRTC mesh (camera, micro, chia sẻ màn hình), không iframe.
  - `/api/meet/config` → `provider: edushare-webrtc` + STUN (+ TURN tuỳ chọn `MEET_TURN_*`).
  - Link họp: `/?meet=EduShare-...&room=...` cùng origin cổng 5500.
  - `docker-compose.yml` chỉ còn redis/mariadb/web — đã gỡ jitsi-*.
  - UI `/legacy` chuyển thẳng sang link họp React.
- **Kiểm thử:** 2 tab (localhost + 127.0.0.1) cùng phòng diễn đàn → 2 tile, remote videoWidth > 0 cả hai phía.

### 20. SỬA NÚT UX/UI REACT KHÔNG HOẠT ĐỘNG
- **Thời gian:** 05/12/2026.
- **Nguyên nhân gốc:** React UI scaffold thiếu handler thật — nhiều nút chỉ trang trí hoặc gắn sai (`Thêm bạn` gọi `setAuthOpen(user.role==='guest')` → khi đã đăng nhập thành `false`; `Hồ sơ của bạn` gắn `null`; danh bạ/forum không có hành động; không có tạo/tham gia nhóm).
- **Fix:**
  - `frontend/src/modals.jsx`: Auth / Thêm bạn / Hồ sơ / Tạo nhóm / Tham gia nhóm / Viết nhật ký + toast.
  - `App.jsx`: nút header theo từng tab; danh bạ có Chấp nhận/Từ chối/Nhắn tin/Kết bạn; Nhật ký có Viết bài; Tôi mở được hồ sơ + tạo/tham gia nhóm; `requireAuth()` thống nhất.
  - CSS: toast, contact actions, side friend list, modal field textarea.
- **Kiểm thử trình duyệt:** Thêm bạn tìm được `hotranminhky0405` (Đã là bạn); Lưu hồ sơ đổi tên OK; Tạo nhóm mở đúng phòng; Viết bài toast OK; Nhắn tin từ danh bạ mở DM.

### 19. TÁCH HỌP NHÓM / GỌI 1-1 + JITSI TỰ HOST TRONG DOCKER
- **Thời gian hoàn thành:** 05/12/2026.
- **Quy tắc nút trên header chat:**
  - Nhóm (`study_group`) & Diễn đàn (`community`): chỉ 1 nút **Họp trực tuyến**, không đổ chuông. Phòng họp cố định theo phòng chat `EduShare-{roomId bỏ ký tự đặc biệt}` → ai muốn vào thì vào (khách chưa đăng nhập cũng vào được, chỉ không gửi thẻ). Thẻ `online_meeting` chỉ gửi lại nếu thẻ gần nhất của phòng đã quá 30 phút.
  - Cá nhân (`direct`): chỉ nút **Gọi thoại** + **Video call**; đổ chuông 45s, Trả lời / Từ chối / Hủy, máy bận, ngoại tuyến, cuộc gọi nhỡ (người gọi gửi tin "Cuộc gọi thoại/video nhỡ"). Chia sẻ màn hình bằng nút `desktop` của Jitsi.
- **Nguyên nhân phải tự host:** `meet.jit.si` nhúng iframe bị giới hạn 5 phút và bắt đăng nhập.
- **Docker (`docker-compose.yml`):** thêm `jitsi-web` (cổng `MEET_PORT` 8000 / 8443), `jitsi-prosody`, `jitsi-jicofo`, `jitsi-jvb` (UDP 10000, `JVB_ADVERTISE_IPS`), network `meet.jitsi`. Mật khẩu `JICOFO_AUTH_PASSWORD` / `JVB_AUTH_PASSWORD` trong `.env` (mẫu trong `.env.example`).
- **`jitsi/custom-config.js`:** nối vào cuối `config.js` của container; ép `config.bosh = location.protocol//location.host/http-bind` (mặc định sinh ra `https://localhost:8443` sai khi chạy HTTP/LAN), tắt websocket XMPP, tắt prejoin/deep-linking. `jitsi/custom-interface_config.js`: ẩn watermark.
- **Backend (`main.py`):**
  - `GET /api/meet/config` → `base_url` = `MEET_PUBLIC_URL` nếu có, mặc định `http://{host người dùng đang vào}:{MEET_PORT}`.
  - WebSocket `/ws` chuyển tiếp `call_invite|call_accept|call_decline|call_cancel|call_end|call_busy` qua `relay_call_signal()`: chỉ cho phép khi `room_id == dm_{email nhỏ}__{email lớn}` của đúng 2 người, `call_id` regex `[A-Za-z0-9_-]{6,64}`; người nhận offline → `call_unavailable`; đồng bộ thiết bị khác của người gửi bằng `self_echo`.
- **Frontend React:**
  - `frontend/src/meet.jsx`: `MeetingLayer` (iframe trực tiếp, cấu hình qua hash), `CallOverlay` (màn hình gọi đến/đi + nhạc chuông WebAudio + rung), `newCallId`, `roomMeetingId`, `callMeetingId`.
  - **Không dùng Jitsi External API:** `external_api.js` hard-code `https://${domain}` và chỉ nhận postMessage từ origin https → hỏng với máy chủ HTTP. Nút cúp máy của Jitsi bị ẩn khi nhúng; rời họp qua nút EduShare để còn gửi `call_end`.
  - `App.jsx`: WebSocket bền theo tài khoản (tự nối lại backoff, ping 25s), đổi phòng chỉ gửi `join_room` — trước đây mỗi lần đổi phòng đóng/mở socket nên có thể rơi tín hiệu gọi.
- **UI cũ `/legacy`:** dùng chung base URL tự host + ID phòng họp cố định như React; ẩn nút họp ở phòng cá nhân (UI cũ không có đổ chuông); bỏ nút gọi thoại nhóm; cache-buster `v=2026.5`.
- **Giới hạn cần biết:** camera/micro/chia sẻ màn hình chỉ chạy trong *secure context*: `localhost` OK; truy cập qua IP LAN bằng HTTP (điện thoại) sẽ bị trình duyệt chặn camera → khi triển khai thật cần HTTPS cho cả web (5500) lẫn Jitsi và đặt `MEET_PUBLIC_URL=https://...`.
- **Kiểm thử:** `scratch/test_call_ws.py` 11/11 PASS (relay, self_echo, chặn giả mạo phòng, offline, call_id sai, ping). Trình duyệt 2 phiên: video call đổ chuông → trả lời → cả 2 vào cùng phòng (jicofo xác nhận 2 participant, session-accept); cúp máy bên A → bên B tự đóng; từ chối → bên gọi ghi "Cuộc gọi video nhỡ"; Diễn đàn: nút Họp trực tuyến → thẻ realtime → bên kia "Tham gia ngay" vào cùng phòng, video truyền qua JVB. Hồi quy: `/`, `/legacy`, `/api/health`, assets, messages (90 tin / ~430ms, avatar URL ngắn), avatar cache immutable đều đạt.

### 18. REACT UI RESPONSIVE (PC / TABLET / MOBILE)
- **Thời gian hoàn thành:** 05/12/2026.
- **Stack:** Vite + React 19 tại `frontend/`, font Be Vietnam Pro, design token xanh học đường `#0068ff`.
- **Layout:** Desktop 3 cột (rail + list + main); Tablet list hẹp hơn; Mobile 1 cột + bottom nav 4 tab (Tin nhắn / Danh bạ / Nhật ký / Tôi).
- **Tính năng UI mới:** Chat realtime (WS), cache tin nhắn local, gửi file, hội họp Jitsi, đăng nhập, forum/contacts/me.
- **Serve:** `main.py` ưu tiên `frontend/dist` tại `/`; UI vanilla cũ tại `/legacy`. Docker multi-stage build Node → copy dist.
- **Dev:** `cd frontend && npm run dev` (proxy API `:5500`). **Build:** `npm run build`.

### 17. GIAO DIỆN MOBILE KIỂU ZALO + HỘI HỌP TRỰC TUYẾN (JITSI)
- **Thời gian hoàn thành:** 05/12/2026.
- **UI mobile kiểu Zalo:** Bottom nav có nhãn (Tin nhắn / Danh bạ / Nhật ký / Tôi); header danh sách "Tin nhắn" + tìm kiếm; bubble gửi màu xanh Zalo; nút gọi thoại / video trên header chat; trang `view-me` (Cá nhân).
- **Hội họp trực tuyến:** Nút 📞/🎥 mở phòng Jitsi Meet (`meet.jit.si`), gửi thẻ `online_meeting` vào đoạn chat, người khác bấm "Tham gia ngay"; modal fullscreen `#modal-meeting` (copy link / rời họp).
- **File:** `index.html`, `style.css`, `app.js` (cache-buster `v=2026.4`).

### 16. FIX GỬI FILE MOBILE + ĐỒNG BỘ AVATAR CSDL + CACHE TIN NHẮN TRÊN THIẾT BỊ
- **Thời gian hoàn thành:** 05/12/2026.
- **1) Gửi file từ điện thoại không hoạt động:**
  - Nguyên nhân: input file ẩn `pointer-events:none` + clear `value` lúc click làm Android/iOS mất handle `content://`; File blob bị invalidate trước khi XHR gửi.
  - Fix: overlay `<input type="file">` trực tiếp lên nút (`.native-file-overlay`), `stabilizePickedFile()` đọc `arrayBuffer` ngay khi chọn, FormData luôn kèm filename tường minh, không clear input trước khi upload xong.
- **2) Đổi avatar chưa đồng bộ CSDL nhanh:**
  - Nguyên nhân: lưu Base64 khổng lồ vào `DBUser.avatar` và nhân bản sang mọi `DBMessage.sender_avatar` → update chậm, API tin nhắn nặng.
  - Fix: `_normalize_avatar_for_storage()` xóa tệp AVT cũ trong `uploads/avatars/`, ghi AVT mới, lưu URL ngắn `/api/avatars/{hash}.ext?v=...` vào CSDL; endpoint `GET /api/avatars/{name}` phục vụ ảnh có cache; khi đọc tin nhắn thay Base64 cũ bằng avatar URL hiện tại của user.
- **3) Tin nhắn vào phòng chậm:**
  - Nguyên nhân: cache chỉ nằm RAM (`AppState.roomMessagesCache`), F5 mất hết; `loadRooms()` không gọi `loadMessages()` khi phòng đang mở.
  - Fix: persistent cache `localStorage` (`edushare_msg_cache_v1_{email}__{roomId}`), vào web hiện cache trước → rồi sync API; `loadRooms`/`loadSavedUser` hydrate cache ngay; API messages bỏ `file_base64` khi đã có `drive_url`.

### 15. HOÀN THIỆN CONTEXT MENU TIN NHẮN CHUẨN ZALO & NÂNG CẤP TÍNH NĂNG GHIM TIN NHẮN
- **Thời gian hoàn thành:** 03/12/2026.
- **Backend (`main.py` & MariaDB):**
  - Bổ sung cột `starred_for_json` (`LongText`, mặc định `"[]"`) trên `DBMessage` và tự động migrate cho cả MariaDB (`INFORMATION_SCHEMA.COLUMNS`) lẫn SQLite (`PRAGMA table_info`).
  - Thêm schema `StarMessageRequest` và endpoint `POST /api/messages/{message_id}/star` (`action`: `"star"` / `"unstar"` / `"toggle"`) yêu cầu xác thực người dùng (`get_auth_user`), chặn đánh dấu tin nhắn đã thu hồi (`400`), lưu danh sách email người đánh dấu theo từng cá nhân và xóa cache `room:{room_id}:messages`.
  - Siết chặt `POST /api/messages/{message_id}/delete-for-me` và `POST /api/rooms/{room_id}/pin-message` bằng `get_auth_user` (`401` nếu chưa đăng nhập); chặn ghim tin nhắn đã thu hồi (`400`); lưu kèm `pinned_by`, `pinned_by_name`, `pinned_at` trong `DBRoom.pinned_message_ids`; đồng bộ trả về `is_pinned`, `pinned_by`, `pinned_by_name`, `pinned_at`, `is_starred` từ `GET /api/rooms/{room_id}/messages` và `POST /api/rooms/{room_id}/messages`; xóa sạch `starred_for_json` khi thu hồi tin nhắn; broadcast WebSocket `pin_updated` kèm thông tin người ghim.
- **Frontend (`index.html`, `style.css`, `app.js`):**
  - Cập nhật `#chat-context-menu` theo đúng bố cục: `Trả lời`, `Chia sẻ`, divider, `Copy tin nhắn` / `Copy liên kết file` / `Copy hình ảnh`, divider, `Ghim tin nhắn` / `Bỏ ghim tin nhắn`, `Đánh dấu tin nhắn` / `Bỏ đánh dấu tin nhắn`, `Chọn nhiều tin nhắn`, `Xem chi tiết`, `Tuỳ chọn khác >` (submenu `#cmenu-more-submenu` gồm `Lưu về máy`, `Xem tin đã đánh dấu`, `Sao chép ID tin nhắn`, `Thu hồi tin nhắn`), divider, `Xóa chỉ ở phía tôi`, cùng dải reaction nhanh ở đáy menu.
  - Sửa `.chat-context-menu` sang `overflow: visible` để không cắt submenu và bổ sung tự động lật trái/lên (`.flip-left`, `.flip-up`) theo kích thước viewport; đồng bộ alias biến CSS (`--bg-card`, `--text-color`, `--primary`) trên cả 3 theme Sáng / Tối / Xanh Bảng Phấn.
  - Bổ sung nút mở nhanh danh sách tin đã lưu (`#btn-open-saved-messages`), modal `#modal-message-detail` (hiển thị người gửi, hội thoại, thời gian, loại tin nhắn, người ghim, cảm xúc, mã tin nhắn, nội dung và nút Ghim/Đánh dấu trực tiếp), modal `#modal-saved-messages` (2 tab `Đã đánh dấu` & `Đã ghim` kèm tìm kiếm, nhảy tới tin nhắn, xem chi tiết, bỏ ghim/bỏ đánh dấu).
  - Hiển thị nhãn `.msg-flag-pill.pinned` (`Đã ghim`) / `.msg-flag-pill.starred` (`Đã đánh dấu`) và nút `.msg-more-actions-btn` (`⋯`) trên từng dòng tin nhắn; cập nhật `checkPinnedMessageBanner()`, `unpinMessage()`, `handleWebSocketMessage('pin_updated')`, và `syncActiveRoomMessages()` để đồng bộ trạng thái tức thì không bị nhảy cuộn trang.
- **Kết quả kiểm thử sau chỉnh sửa:**
  - `python -m py_compile main.py` & `node --check app.js`: đạt 100%.
  - Kiểm thử API & MariaDB đa người dùng (`verify_pin_1` / `verify_pin_2`): xác thực `401` khi chưa đăng nhập, `is_starred` tách biệt theo từng user, `is_pinned` + `pinned_by_name` đồng bộ đa user, chặn `400` khi ghim/đánh dấu tin nhắn đã thu hồi, và dọn sạch dữ liệu test khỏi DB.
  - Kiểm thử trực quan trong trình duyệt tại `http://localhost:5500`: context menu đầy đủ mục, submenu `Tuỳ chọn khác` lật trái chuẩn xác trong viewport, modal `Chi tiết tin nhắn`, modal `Tin nhắn đã lưu` (2 tab `Đã đánh dấu` & `Đã ghim`), và banner/nhãn `Đã ghim` hiển thị chính xác.









