Giai đoạn 1: bản local sạch (1-2 buổi)

Tách code thành 3 phần: state, logic thuần (không đụng DOM), render
Viết checkWinner(board) thành hàm thuần (pure function) để dễ test
Dùng class Game hoặc closure, tự so sánh hai cách và rút ra khác biệt

Giai đoạn 2: nâng cấp tư duy

Cho phép bàn cờ n×n, thắng khi có k ô liên tiếp. Thuật toán kiểm tra thắng sẽ không còn hardcode được nữa
AI minimax, rồi thêm alpha-beta pruning
Undo/redo bằng history stack
Viết unit test cho logic (Vitest hoặc Jest)

Giai đoạn 3: online

Node.js + Express + Socket.IO
Server giữ state và kiểm tra nước đi hợp lệ, client chỉ hiển thị
Xử lý phòng chơi, ngắt kết nối, kết nối lại
Học thêm: event loop, async/await, xử lý lỗi

Điều nên luyện song song

Debug bằng DevTools (breakpoint, tab Network, tab WS)
Git: commit nhỏ, đặt tên rõ ràng
Đọc code của người khác: tìm repo tic tac toe trên GitHub và so sánh với cách của bạn