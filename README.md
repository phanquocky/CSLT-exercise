# Basecamp CTF

Web lab C/C++ cơ bản cho sinh viên: xem source, nhập input hoặc viết C/C++ để sinh input, sau đó xem output/flag. Mỗi lần chạy được tách thành container không có network, filesystem chỉ đọc và có giới hạn tài nguyên.

## Chạy nhanh

Yêu cầu Docker Desktop/Docker Engine đang chạy.

```bash
docker compose up -d --build
brew install cloudflared                          
cloudflared tunnel --url http://localhost:3000 
```

Mở <http://localhost:3000>. Dịch vụ chạy nền sau khi đóng terminal. Xem trạng thái bằng `docker compose ps` và dừng bằng `docker compose stop`.

Nếu trình duyệt báo mất kết nối, kiểm tra Docker Desktop đang chạy rồi dùng `docker compose up -d` để bật lại dịch vụ.

Chạy backend trực tiếp (sau khi đã build hai image sandbox):

```bash
npm start
```

## Gợi ý và trang giảng viên

Giảng viên mở <http://localhost:3000/admin>, đăng nhập bằng mật khẩu mặc định `123456789` rồi bật/tắt gợi ý cho từng level. Sinh viên đã mở khoá level sẽ thấy thông báo ở giữa màn hình sau khoảng 5 giây khi đang mở tab. Sau khi đóng thông báo, nội dung gợi ý vẫn nằm ở đầu level cho đến khi giảng viên tắt.

Muốn đổi mật khẩu, đặt `ADMIN_TOKEN=...` trong file `.env` cạnh `docker-compose.yml`. Trạng thái bật/tắt gợi ý được lưu trong Docker volume `hint-state`, hoặc trong `.ctf-state/hints.json` khi chạy bằng `npm start`.

## Thêm level

Mỗi level có thư mục riêng trong `levels/`. Tên thư mục có dạng `levelN` với số thứ tự bắt đầu từ 1.

```text
levels/
└── level1/
    ├── level.json   # Tiêu đề, độ khó, mô tả, chủ đề, gợi ý (ẩn tới khi admin bật) và chế độ nhập
    ├── level1.c     # Source cho sinh viên xem
    ├── level1.flag  # Flag của level
    └── build.flags  # (Không bắt buộc) cờ biên dịch thêm, ví dụ -fwrapv
```

1. Tạo thư mục mới, ví dụ `levels/level2/`, và lấy `level1/level.json` làm mẫu cấu hình.
2. Thêm đúng một file nguồn `level2.c` hoặc `level2.cpp` và file `level2.flag`. Chọn `inputMode` là `argv` hoặc `stdin` và đặt `generatorEnabled` theo nhu cầu của bài.
3. Nếu chương trình đọc flag từ file, dùng đường dẫn `/opt/flags/level2.flag` trong container.
4. Chạy `docker compose up -d --build`. Docker tự biên dịch các level và web hiển thị chúng theo thứ tự số.

Trường `difficulty` trong `level.json` nhận một trong các giá trị `easy`, `medium`, `hard`, `insane`. Web gom các level liên tiếp cùng độ khó thành một nhóm, nên hãy đánh số level theo thứ tự độ khó tăng dần.

Các level đều được biên dịch bằng `-O0 -Wall -Wextra`. Một số bài phụ thuộc vào cách sắp xếp stack/heap (level 8, 9, 11), nên sau khi đổi cờ biên dịch hoặc phiên bản gcc cần kiểm tra lại lời giải trong `answer.md`.

Để yêu cầu flag của một level trước, thêm `"requiresFlagFrom": "level1"` vào `level.json` của level cần khóa. Quyền mở khóa được lưu trong phiên trình duyệt. Sau khi backend khởi động lại, sinh viên cần nhập lại flag.

Flag chỉ nằm trong challenge image. Container biên dịch code sinh input là image khác, không có source, binary hay flag của level.

## Giới hạn và vận hành lớp học

- Mặc định tối đa 12 lượt chạy đồng thời, 100 lượt trong hàng đợi.
- Mỗi IP được gửi 60 lượt/phút.
- Mỗi container có 64 MB RAM, 0.5 CPU, tối đa 64 process và mặc định 3 giây chạy.
- Có thể chỉnh `MAX_CONCURRENT_RUNS`, `MAX_QUEUE_SIZE`, `RUN_TIMEOUT_MS` qua biến môi trường.

Mount Docker socket trao quyền cao cho web container. Hãy chạy máy chủ này trên một VM riêng, không đặt chung với dịch vụ nhạy cảm. Khi triển khai Internet, đặt reverse proxy HTTPS và rate limiting ở phía trước.

## Kiểm thử

```bash
npm test
docker build -f docker/Dockerfile.challenges .
```
