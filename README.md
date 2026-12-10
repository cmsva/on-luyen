<p align="center">
  <img src="icon.png" alt="OnLuyen AI Assistant Logo" width="88" height="88" />
</p>

<h1 align="center">OnLuyen AI Assistant</h1>

<p align="center">
  <strong>Tiện ích mở rộng Google Chrome hỗ trợ học tập và giải bài tập thông minh tích hợp AI API Gateway</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white" alt="HTML5" />
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white" alt="CSS3" />
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black" alt="JavaScript" />
  <img src="https://img.shields.io/badge/Google%20Chrome-Extension%20MV3-0d9488?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Extension Manifest V3" />
</p>

<p align="center">
  Bản quyền thuộc về <strong>Vũ Hoàng An</strong> • Thuê API AI tại <a href="https://hoangandev.com"><strong>hoangandev.com</strong></a>
</p>

---

## Giới thiệu

**OnLuyen AI Assistant** là tiện ích mở rộng cho **Google Chrome (Manifest V3)** được xây dựng thuần bằng **HTML, CSS và JavaScript**, giúp trích xuất câu hỏi bài tập, kết nối trực tiếp tới các mô hình AI qua **API Gateway**, tự động nạp đáp án kèm giải thích và hỗ trợ hiển thị/đánh dấu đáp án trực quan trên trang làm bài.

---

## Thuê API AI

Bạn cần **Base URL + API Key** ổn định, tốc độ cao, hỗ trợ nhiều model (OpenAI, Claude/Anthropic, DeepSeek, MiniMax...) để dùng ngay với tính năng **AI API Gateway** của tiện ích?

- Thuê API AI trực tiếp tại: **[https://hoangandev.com](https://hoangandev.com)**

---

## Tính năng nổi bật

### 1. Thu thập đề bài đa phương án (Chế độ ẩn danh)
- **Quét Network thụ động (`Fetch` / `XHR`)**: Lắng nghe gói tin JSON trong `MAIN` world qua `interceptor.js` mà không can thiệp DOM khi chưa cần thiết.
- **Chọn Request Tự động / Thủ công**: Tự động chọn gói tin có nhiều câu hỏi nhất hoặc cho phép chọn thủ công từ danh sách request đã bắt và lưu tùy chọn.
- **Quét giao diện trang (DOM)** & **Dán JSON thủ công**: Dự phòng linh hoạt cho nhiều cấu trúc trang bài tập khác nhau.
- Hỗ trợ đầy đủ các dạng câu hỏi: **Trắc nghiệm (A/B/C/D)**, **Đúng / Sai (nhiều mệnh đề)** và **Trả lời ngắn**.

### 2. Tích hợp AI API Gateway (Cài đặt riêng + Hỏi AI 1 chạm)
- **Hỗ trợ sẵn 4 chuẩn API phổ biến**:
  - `OpenAI` (OpenAI-Compatible Gateway)
  - `Anthropic` (Claude Messages API)
  - `DeepSeek` (hỗ trợ cả model reasoning có thẻ `<think>`)
  - `MiniMax`
- **Kiểu xác thực linh hoạt**: Tùy chọn **Bearer Token** (`Authorization: Bearer ...`) hoặc **API-Key** (`x-api-key: ...`).
- **Tải Model & Nhập mã Model thủ công**: Bấm **Load Model** để lấy danh sách từ `/models`, hoặc gõ trực tiếp bất kỳ mã model nào vào ô thủ công.
- **Test thử kết nối & Lưu cấu hình**: Kiểm tra kết nối kèm thời gian phản hồi (ms), lưu cục bộ trong `chrome.storage.local`. Các lần dùng sau chỉ cần bấm **Bắt đầu — Hỏi AI & Tự nạp đáp án**.
- **Chạy ngầm bằng Service Worker (`background.js`)**: Quá trình hỏi AI vẫn tiếp tục hoàn tất, tự parse JSON đáp án và nạp vào trang ngay cả khi đóng cửa sổ popup.

### 3. Tự động điền bài & Persistent AI Highlight
- **Chế độ Default**: Hỗ trợ áp dụng đáp án cho cả trang hiển thị từng câu và trang hiển thị nhiều câu cùng lúc.
- **Chế độ Version 1 (Step-by-step)**: Tự động chọn đáp án câu hiện tại → chờ nút **TRẢ LỜI** → bấm chuyển câu tiếp theo tuần tự.
- **Persistent AI Highlight Engine**: Tự động khôi phục phần tô vàng đáp án AI khi tải lại trang (F5) hoặc khi ứng dụng Angular SPA render lại câu hỏi.
- **Cửa sổ Trợ lý (Viewer)**: Xem đầy đủ câu hỏi, đáp án đề xuất, phần giải thích vì sao và sao chép prompt thủ công khi cần.
- **Giao diện 2D phẳng (Flat UI)**: Thiết kế tối giản, rõ ràng, bo góc 5px, hiển thị biểu tượng `icon.png` trên Extension, Popup và thông báo nhắc nhở.

---

## Công nghệ sử dụng

- **HTML5**: Cấu trúc giao diện Popup và trang Cài đặt AI Gateway (`popup.html`).
- **CSS3**: Phong cách thiết kế 2D phẳng tối giản, viền 1px sắc nét (`popup.css`).
- **JavaScript (ES6+)**: Content Scripts, Network Interceptor, Background Service Worker (`content.js`, `interceptor.js`, `background.js`, `popup.js`).
- **Google Chrome Extension (Manifest V3)**: Sử dụng `chrome.storage.local`, `chrome.tabs`, `chrome.runtime`, Service Worker và `MAIN` world content script (`manifest.json`).

---

## Cấu trúc thư mục

```text
on-luyen/
├── manifest.json       # Cấu hình Chrome Extension (Manifest V3)
├── background.js       # Service Worker xử lý AI API Gateway & job chạy ngầm
├── interceptor.js      # Hook Fetch/XHR thụ động (MAIN world)
├── content.js          # Quét đề, tạo prompt, viewer, áp dụng đáp án & highlight
├── popup.html          # Giao diện Popup chính
├── popup.css           # Giao diện 2D phẳng (Flat UI)
├── popup.js            # Logic điều khiển Popup & Hỏi AI
├── settings.html       # Tab cài đặt AI Gateway riêng (tránh mất dữ liệu khi copy/paste)
├── settings.css        # Style 2D phẳng cho trang Cài đặt AI
├── settings.js         # Logic Load Model, Test thử & Lưu cấu hình AI
├── icon.png            # Biểu tượng tiện ích
└── README.md           # Tài liệu hướng dẫn dự án
```

---

## Hướng dẫn cài đặt trên Google Chrome

1. Tải mã nguồn về máy:
   ```bash
   git clone https://github.com/cmsva/on-luyen.git
   ```
2. Mở trình duyệt **Google Chrome**, truy cập địa chỉ: `chrome://extensions/`
3. Bật chế độ **Developer mode (Chế độ dành cho nhà phát triển)** ở góc trên bên phải.
4. Bấm **Load unpacked (Tải tiện ích đã giải nén)** và chọn thư mục `on-luyen`.
5. Ghim biểu tượng **OnLuyen AI Assistant** lên thanh công cụ Chrome để sử dụng nhanh.

---

## Hướng dẫn cấu hình & sử dụng AI Gateway

1. Mở popup **OnLuyen AI Assistant**, bấm biểu tượng bánh răng (**Cài đặt AI**).
2. Chọn **Kiểu API** (`OpenAI`, `Anthropic`, `DeepSeek`, `MiniMax`) và **Kiểu xác thực** (`Bearer` hoặc `API-Key`).
3. Nhập **Base URL** và **API Key** (có thể thuê API AI tại **[hoangandev.com](https://hoangandev.com)**).
4. Bấm **Load Model** để chọn từ danh sách hoặc nhập trực tiếp **Mã Model thủ công**.
5. Bấm **Test thử** để xác nhận kết nối thành công, sau đó bấm **Lưu cài đặt**.
6. Quay lại màn hình chính và bấm **Bắt đầu — Hỏi AI & Tự nạp đáp án**.

---

## Bản quyền & Lưu ý

- **Bản quyền (Copyright)**: © 2026 **Vũ Hoàng An** ([hoangandev.com](https://hoangandev.com)). Mọi quyền được bảo lưu.
- **Thuê API AI**: [https://hoangandev.com](https://hoangandev.com)
- **Lưu ý sử dụng**: Kết quả trả về từ trí tuệ nhân tạo mang tính chất hỗ trợ tham khảo và học tập — hãy luôn kiểm tra lại đáp án và phần giải thích để nắm vững kiến thức.
