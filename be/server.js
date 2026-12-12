import { createServer } from "http"; // module http có sẵn của Node, dùng để tạo HTTP server thô
import { Server } from "socket.io"; // lớp quản lý toàn bộ kết nối socket (sẽ dùng ở bước TODO 1)
import express from "express"; // framework HTTP, hiện chưa dùng route nào
 
const app = express(); // app là hàm xử lý request của Express
const httpServer = createServer(app); // bọc app vào HTTP server để Express và Socket.IO dùng chung một cổng
const io = new Server(httpServer, {
    cors: {
        origin: "http://localhost:5173"
    }
}); // (dòng của bạn) io quản lý mọi socket; mọi client kết nối qua nó. Lưu ý: chưa có cors, cần thêm khi client chạy ở cổng khác (Vite 5173)

const size = 5; // số quân liên tiếp cần có để thắng
const board_size = 15; // cạnh bàn cờ: 15 x 15 ô

// Tạo bàn cờ mới toàn null (null = ô trống)
function createBoard() {
  // Array.from gọi hàm callback một lần cho MỖI hàng => mỗi hàng là một mảng riêng biệt
  return Array.from({ length: board_size }, () => Array(board_size).fill(null));
}

// Trạng thái duy nhất của server (vì chỉ có một phòng)
const game = {
  board: createBoard(),
  turn: "X", // lượt hiện tại, X đi trước
  players: { X: null, O: null }, // socket.id của người ngồi ghế X và O, null là ghế trống
  winner: null, // null = chưa ai thắng, ngược lại là 'X' hoặc 'O'
};

function countD(board, i, j, di, dj, type) {
  let count = 0; 
  i += di; 
  j += dj;
  while (i >= 0 && i < board_size && j >= 0 && j < board_size && board[i][j] === type) {
    count++; 
    i += di; 
    j += dj;
  }
  return count; 
}

function checkWin(board, i, j, type) {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  return dirs.some(
    ([di, dj]) =>
      1 + countD(board, i, j, di, dj, type) + countD(board, i, j, -di, -dj, type) >= size
  ); 
}

function reset() {
  game.board = createBoard();
  game.turn = "X"; 
  game.winner = null; 
}


// 2. io.on("connection", (socket) => { ... }) và bên trong:
//    a. chia ghế X / O / người xem, gửi "init" riêng cho socket đó
//    b. socket.on("move", ({ i, j }) => { ... })
//    c. socket.on("reset", () => { ... })
//    d. socket.on("disconnect", () => { ... })
function snapshot() {
  return {
    board: game.board,
    turn: game.turn,
    winner: game.winner,
    // Chỉ gửi "ghế đã có người chưa" (true/false), KHÔNG gửi socket.id vì đó là thông tin nội bộ
    seats: { X: game.players.X !== null, O: game.players.O !== null },
  };
}
//socket là đường dây riêng nối server với đúng một client -> chạy 1 LẦN cho MỖI client vừa vào
io.on("connection", (socket) => { 
    console.log(`${socket.id} is connecting, total: ${io.engine.clientsCount}`);
    let mySymbol = null; // X / O / null (người xem)
    socket.emit("init", {mySymbol, ...snapshot()})

    socket.on("join", () => {
    if (mySymbol !== null) return; 

    if (game.players.X === null) {
      game.players.X = socket.id; // ai bấm trước nhận X
      mySymbol = "X";
    } else if (game.players.O === null) {
      game.players.O = socket.id;
      mySymbol = "O";
    } else {
      return; // hết ghế, không làm gì
    }

    socket.emit("init", { mySymbol, ...snapshot() }); // báo riêng người vừa join: bạn là X/O
    socket.broadcast.emit("state", snapshot());        // báo MỌI NGƯỜI KHÁC (trừ người gửi): ghế đã có người
  });

    
    socket.on("move", ({i,j}) => {
      if (mySymbol === null || mySymbol !== game.turn) return;
      if (game.players.X === null || game.players.O === null) return;     // cần đủ 2 người
      if (game.winner !== null) return;                                   // ván đã kết thúc
      if (i < 0 || i >= board_size || j < 0 || j >= board_size) return;   // trong biên
      if (game.board[i][j] !== null) return;                              // ô phải trống
      game.board[i][j] = mySymbol; // ghi quân

      if (checkWin(game.board, i , j, mySymbol)){
        game.winner = mySymbol;
      } else {
        game.turn = mySymbol == 'X' ? 'O' : 'X';
      }
      io.emit("state", snapshot()) // io gửi all
    })

    socket.on("reset", () => {
      mySymbol = null;
      reset();
      io.emit("state", snapshot());
    })

    socket.on("disconnect", () => {
      console.log(`${socket.id} thoát`);
      if (mySymbol !== null) {
        game.players[mySymbol] = null;  // trả ghế
        io.emit("state", snapshot());   // báo mọi người còn lại: ghế này đã trống
      }
    });
})

// 3. httpServer.listen(PORT)  (dùng httpServer, KHÔNG dùng app.listen)
httpServer.listen(3000, () => console.log("Server: http://localhost:3000")); // httpServer, không phải app
