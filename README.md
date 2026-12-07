# All In Party

Quiz trắc nghiệm có cược điểm, chơi realtime: máy chiếu (/screen), điện thoại người dẫn (/host) và điện thoại người chơi (/play).
Đã thử với 150 và 300 người chơi cùng lúc.

## Chạy thử trên máy

```
npm install
HOST_CODE=ABC123 ROOM_CODE="SAO VANG" npm start
```

Mở http://localhost:3000/screen, http://localhost:3000/host?demo=1 (đăng nhập ABC123) và http://localhost:3000/play.
Với `?demo=1`, menu ••• của người dẫn có nút "Thêm 20 người chơi ảo" để tập dượt.

## Đưa lên Render

1. Giải nén file zip. Tất cả file nằm cùng một cấp (không có thư mục con), giống bản Gieo Quẻ: vào repo GitHub → Add file → Upload files → chọn hết các file → Commit.
2. Render → New → Web Service → chọn repo. Build command: `npm install`. Start command: `npm start`.
3. Instance type: Starter (gói Free ngủ khi không có truy cập, không dùng cho sự kiện).
4. Environment:
   - `HOST_CODE`: mã người dẫn (6 ký tự).
   - `ROOM_CODE`: mã phòng người chơi nhập, ví dụ `SAO VANG`.
   - Khuyến nghị: thêm Disk gắn vào `/data` và đặt `STATE_DIR=/data` để máy chủ khởi động lại vẫn giữ người chơi và điểm.
5. Mở `https://<ten-dich-vu>.onrender.com/health`, thấy `ok` là xong.

## Âm thanh

- File âm thanh: `bg.mp3` (nhạc nền), `spin-high.mp3`, `spin-low.mp3` (vòng quay biến động), `coin.mp3` (điện thoại khi được cộng điểm), `rank.mp3` (công bố hạng), `card.mp3` (lật thẻ quán quân), `click.mp3` (bấm nút trên điện thoại). Muốn đổi nhạc thì thay file cùng tên.
- Trình duyệt chỉ phát tiếng sau lần bấm đầu tiên: mở /screen xong, bấm nút loa ở góc dưới phải một lần. Bấm lần nữa để tắt/bật tiếng.

## Soạn câu hỏi

Mở `/editor` (đăng nhập bằng `HOST_CODE`) hoặc từ menu ••• của người dẫn → "Soạn câu hỏi". Câu hỏi và ảnh lưu vào `STATE_DIR` nếu có đặt, nên nhớ gắn Disk trên Render.

## Sửa nội dung

- `questions.json`: mỗi câu có `topic`, `question`, `choices` (2–4 lựa chọn), `answer` (A = 0, B = 1, C = 2, D = 3). Câu sai định dạng sẽ bị bỏ qua và có cảnh báo trong log.
- `config.json`: tên game (`brandTop`, `brandBottom`, `gameTitle`), `presentedBy`, `startPoints`, `minBet`, `betStep`, `answerSeconds` (0 = không giới hạn), `maxPlayers`, `departments`.
- Sửa xong: deploy lại, rồi trên điện thoại người dẫn chọn ••• → "Chơi lại từ đầu…" để nạp câu hỏi mới.

Không deploy lại trong ngày sự kiện. Luật chơi, flow và cách xử lý sự cố có trong file PDF đi kèm.
