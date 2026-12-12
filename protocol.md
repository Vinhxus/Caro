# Caro online: thiết kế giao thức, server, client

Nguyên tắc: **server giữ toàn bộ trạng thái ván cờ và elo**. Client chỉ gửi ý định (find, move) và hiển thị những gì server gửi về.

---

## 1. Dữ liệu server giữ

| Tên | Kiểu | Ý nghĩa |
|---|---|---|
| `players` | `Map<userId, { id, name, elo }>` | Hồ sơ người chơi. Elo do server giữ, client không gửi |
| `queue` | `{ userId, socketId, elo, joinedAt }[]` | Người đang chờ ghép trận |
| `rooms` | `Map<roomId, Room>` | Các ván đang diễn ra |
| `socketToRoom` | `Map<socketId, roomId>` | Tra nhanh từ kết nối ra ván |

```ts
interface Room {
  id: string;
  board: (caroType | null)[][];
  turn: caroType;                       // lượt hiện tại, chỉ server được sửa
  players: { X: PlayerRef; O: PlayerRef };
  status: 'playing' | 'finished';
  disconnectTimer?: Timeout;            // đếm ngược khi có người rớt mạng
}
interface PlayerRef { userId: string; socketId: string; online: boolean }
```

---

## 2. Bảng sự kiện

### Client gửi lên server (C → S)

| Sự kiện | Dữ liệu | Server xử lý | Server trả lời |
|---|---|---|---|
| `find` | `{ id }` | Tra elo của `id`. Đưa vào `queue`. Tìm đối thủ có elo gần nhất (chênh lệch ≤ ngưỡng, ngưỡng tăng dần theo thời gian chờ). Nếu có thì `createRoom` | Người gọi: `waiting`. Nếu ghép được: cả hai nhận `matched` |
| `cancel_find` | `{}` | Xóa khỏi `queue` | không |
| `move` | `{ i, j }` | 1) Tìm room từ `socketToRoom`. 2) `isValidMove`. 3) Ghi quân. 4) `checkWin`, nếu thắng thì `endGame`. 5) Nếu bàn đầy thì `endGame` hòa. 6) Nếu chưa xong thì đổi `turn` | Hợp lệ: cả hai nhận `state` (hoặc `game_over`). Không hợp lệ: chỉ người gửi nhận `move_rejected` |
| `resign` | `{}` | `endGame` với đối thủ thắng, lý do `resign` | Cả hai nhận `game_over` |
| `rejoin` | `{ id }` | Tìm room có `id` này đang `playing`, gắn socket mới, hủy `disconnectTimer`, đặt `online = true` | Người gọi: `matched` (đầy đủ trạng thái hiện tại). Đối thủ: `opponent_reconnected` |

### Server gửi xuống client (S → C)

| Sự kiện | Dữ liệu | Gửi cho | Client làm gì |
|---|---|---|---|
| `waiting` | `{}` | người gọi `find` | `phase = 'searching'` |
| `matched` | `{ roomId, mySymbol, opponent: { name, elo }, board, turn }` | cả hai | Lưu state, `phase = 'playing'` |
| `state` | `{ board, turn, lastMove: { i, j } }` | cả hai | `setBoard`, `setTurn` |
| `move_rejected` | `{ reason }` | người gửi `move` | Hiện thông báo nhỏ, không đổi board |
| `game_over` | `{ winner: 'X'\|'O'\|null, reason: 'win'\|'draw'\|'resign'\|'disconnect', board, eloChange: { X, O } }` | cả hai | `phase = 'finished'`, hiện kết quả và elo mới |
| `opponent_disconnected` | `{ graceSec }` | người còn lại | Hiện "đối thủ mất kết nối, chờ N giây" |
| `opponent_reconnected` | `{}` | người còn lại | Tắt thông báo trên |

### Sự kiện kết nối có sẵn của Socket.IO

| Sự kiện | Server xử lý |
|---|---|
| `disconnect` | Nếu đang trong `queue` thì xóa. Nếu đang trong room `playing`: đặt `online = false`, gửi `opponent_disconnected`, bật `disconnectTimer` (ví dụ 30 giây). Hết giờ mà chưa `rejoin` thì `endGame` với lý do `disconnect`, đối thủ thắng |

---

## 3. Hàm ở server

### Hàm thuần (không đụng socket, không đụng Map toàn cục, dễ viết test)

| Hàm | Nhận | Trả |
|---|---|---|
| `createBoard(n)` | số n | bàn cờ n×n toàn `null` |
| `checkWin(board, i, j, symbol, k)` | bàn cờ, ô vừa đánh, quân, số quân liên tiếp để thắng | `boolean` |
| `isFull(board)` | bàn cờ | `boolean` |
| `isValidMove(room, symbol, i, j)` | ván, quân của người gửi, ô | `{ ok: true }` hoặc `{ ok: false, reason }` (sai lượt, ô đã có quân, ngoài biên, ván đã kết thúc) |
| `calcElo(eloA, eloB, resultA)` | elo hai bên, kết quả của A (1 thắng, 0.5 hòa, 0 thua) | `{ deltaA, deltaB }` |

Công thức elo, K = 32:
- `expectedA = 1 / (1 + 10 ** ((eloB - eloA) / 400))`
- `deltaA = Math.round(K * (resultA - expectedA))`
- `deltaB = -deltaA`

### Hàm có tác dụng phụ (đụng state hoặc socket)

| Hàm | Việc làm |
|---|---|
| `enqueue(userId, socketId)` / `dequeue(socketId)` | Thêm/xóa khỏi `queue` |
| `tryMatch()` | Duyệt `queue`, chọn cặp phù hợp, gọi `createRoom` |
| `createRoom(a, b)` | Chọn ngẫu nhiên ai là X, tạo `Room`, cập nhật `socketToRoom`, gửi `matched` |
| `handleMove(socket, { i, j })` | Luồng của sự kiện `move` ở trên |
| `endGame(room, winner, reason)` | Đặt `status = 'finished'`, gọi `calcElo`, cập nhật `players`, gửi `game_over`, dọn `socketToRoom` |
| `handleDisconnect(socket)` | Luồng của sự kiện `disconnect` ở trên |
| `emitToRoom(room, event, payload)` | Gửi cho cả hai người |

---

## 4. Client

### State

| State | Kiểu | Nguồn |
|---|---|---|
| `phase` | `'idle' \| 'searching' \| 'playing' \| 'finished'` | do client điều khiển theo sự kiện nhận về |
| `mySymbol` | `caroType \| null` | từ `matched` |
| `opponent` | `{ name, elo } \| null` | từ `matched` |
| `board` | `(caroType \| null)[][]` | từ `matched` và `state` |
| `turn` | `caroType` | từ `matched` và `state` |
| `result` | `{ winner, reason, eloChange } \| null` | từ `game_over` |
| `opponentOnline` | `boolean` | từ `opponent_disconnected` / `opponent_reconnected` |

State chỉ của giao diện (không cần gửi đi đâu): ô đang hover, thông báo `move_rejected`.

### Hành động của người dùng

| Hành động | Điều kiện | Việc làm |
|---|---|---|
| Bấm "Tìm trận" | `phase === 'idle'` hoặc `'finished'` | `emit('find', { id })` |
| Bấm "Hủy" | `phase === 'searching'` | `emit('cancel_find')` |
| Bấm một ô | `phase === 'playing'` **và** `turn === mySymbol` **và** ô trống | `emit('move', { i, j })`. **Không tự sửa board**, chờ `state` từ server |
| Bấm "Đầu hàng" | `phase === 'playing'` | `emit('resign')` |

### Hàm / hook ở client

| Tên | Việc làm |
|---|---|
| `useGameSocket()` | Tạo socket, đăng ký các sự kiện S → C ở mục 2, trả ra state và các hàm `find`, `move`, `resign`. Nhớ hủy đăng ký khi component bị gỡ |
| `Board` | Nhận `board`, `onCellClick`, `disabled`. Chỉ vẽ lưới |
| `PlayerInfo` | Nhận `{ name, elo, symbol, isTurn }`, hiển thị một người chơi |
| `ResultModal` | Nhận `result`, hiển thị kết quả và nút chơi lại |

---

## 5. Luồng một ván (để tự kiểm tra thiết kế)

1. A và B cùng bấm "Tìm trận": `find` hai lần, A nhận `waiting`, đến lúc B vào thì cả hai nhận `matched`.
2. A (X) bấm ô `(1,1)`: `move { 1, 1 }`. Server hợp lệ, ghi quân, đổi `turn = O`, gửi `state` cho cả A và B.
3. B bấm ô đã có quân: server trả `move_rejected` riêng cho B, board không đổi.
4. A đánh đủ k quân liên tiếp: server thấy `checkWin = true`, `endGame`, tính elo, gửi `game_over` cho cả hai.
5. B rớt mạng giữa ván: A nhận `opponent_disconnected`. 30 giây sau B không quay lại: A nhận `game_over` (lý do `disconnect`).

## 6. Câu hỏi mở (bạn tự quyết)

- Người chơi lấy `id` từ đâu? (đăng nhập, hay tạm thời lưu `localStorage`)
- Hai người cùng elo, thời gian chờ tối đa bao lâu thì cho ghép với người chênh lệch lớn hơn?
- Có cho "chơi lại với cùng đối thủ" không, hay luôn quay về tìm trận?
- Hết thời gian suy nghĩ một nước đi thì xử lý ra sao?
