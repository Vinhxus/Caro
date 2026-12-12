import { useEffect, useState } from "react";
import { io } from "socket.io-client";

type Carotype = "X" | "O";

interface Game {
  mySymbol: Carotype | null; // null = người xem
  board: (Carotype | null)[][];
  turn: Carotype;
  winner: Carotype | null;
  seats: { X: boolean; O: boolean }; // ghế nào đã có người
}

// Tạo socket NGOÀI component: chỉ tạo đúng 1 lần, không bị tạo lại mỗi lần render
// autoConnect:false = chưa kết nối ngay, đợi đăng ký xong listener (trong useEffect) rồi mới kết nối
const socket = io("http://localhost:3000", { autoConnect: false });

type SeatStatus = "me" | "other" | "empty";

// Ô thông tin một người chơi
function PlayerCard({
  symbol,
  status,
  label,
  isTurn,
}: {
  symbol: Carotype;
  status: SeatStatus;
  label: string;
  isTurn: boolean;
}) {
  const isX = symbol === "X";
  // Mỗi trạng thái một kiểu: ghế của MÌNH tô nền + viền dày theo màu, ghế trống viền đứt
  const boxStyle =
    status === "me"
      ? isX
        ? "ring-4 ring-red-400 bg-red-400/20"
        : "ring-4 ring-green-400 bg-green-400/20"
      : status === "empty"
      ? "border border-dashed border-slate-500 text-slate-400"
      : "border border-white";

  return (
    <div className={`flex flex-col items-center gap-1 px-6 py-3 rounded-2xl w-36 ${boxStyle}`}>
      <span className={`text-4xl font-bold ${isX ? "text-red-400" : "text-green-400"}`}>{symbol}</span>
      <span className={status === "me" ? "font-bold" : ""}>{label}</span>
      {isTurn && <span className="text-yellow-300 text-sm">● Đang tới lượt</span>}
    </div>
  );
}

function App() {
  const [game, setGame] = useState<Game>();

  useEffect(() => {
    const onInit = (data: Game) => setGame(data); // trạng thái đầu, có cả mySymbol
    // "state" server gửi chỉ có board, turn, winner, seats (không có mySymbol)
    const onState = (s: Omit<Game, "mySymbol">) => setGame((g) => (g ? { ...g, ...s } : g));

    socket.on("init", onInit); // đăng ký TRƯỚC khi kết nối, để không lỡ tin "init"
    socket.on("state", onState);
    socket.connect();

    return () => {
      // hàm dọn: chạy khi component bị gỡ
      socket.off("init", onInit);
      socket.off("state", onState);
      socket.disconnect();
    };
  }, []); // [] = chỉ đăng ký một lần

  function handleClick(i: number, j: number) {
    if (!game || game.mySymbol !== game.turn) return; // chặn bớt cho đỡ gửi thừa (server vẫn kiểm tra lại)
    socket.emit("move", { i, j }); // chỉ XIN đánh; board đổi khi nhận "state"
  }

  if (!game) return <div className="min-h-screen bg-slate-900 text-white p-4">Đang kết nối...</div>;

  const { board, turn, winner, mySymbol, seats } = game;

  // Một ghế đang ở trạng thái nào: trống / của mình / của người khác
  const statusOf = (s: Carotype): SeatStatus => (!seats[s] ? "empty" : s === mySymbol ? "me" : "other");
  const labelOf = (s: Carotype) => {
    const st = statusOf(s);
    if (st === "me") return "BẠN";
    if (st === "empty") return "Đang chờ...";
    return mySymbol === null ? "Người chơi" : "Đối thủ";
  };

  const canJoin = mySymbol === null && (!seats.X || !seats.O); // là người xem và còn ghế trống
  const bothSeated = seats.X && seats.O;

  function statusText(): string {
    if (winner) {
      if (mySymbol === null) return `${winner} thắng!`;
      return winner === mySymbol ? "Bạn thắng!" : "Bạn thua";
    }
    if (!bothSeated) return "Đang chờ đủ 2 người chơi...";
    if (turn === mySymbol) return "Tới lượt bạn!";
    return `Lượt của ${turn}`;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900 overflow-auto gap-20 text-white">
      <PlayerCard symbol="X" status={statusOf("X")} label={labelOf("X")} isTurn={turn === "X" && !winner && bothSeated} />

      <div className="flex flex-col items-center gap-4">
        {/* Dòng to nhất: cho biết bạn là ai, cùng màu với quân của bạn */}
        {mySymbol ? (
          <div className={`text-2xl font-bold ${mySymbol === "X" ? "text-red-400" : "text-green-400"}`}>
            Bạn là {mySymbol}
          </div>
        ) : (
          <div className="text-2xl text-slate-300">{bothSeated ? "Phòng đầy, bạn đang xem" : "Bạn đang xem"}</div>
        )}

        {canJoin && (
          <button
            onClick={() => socket.emit("join")}
            className="bg-yellow-400 text-slate-900 font-bold rounded px-6 py-2 cursor-pointer"
          >
            Tham gia
          </button>
        )}

        <div className="h-6">{statusText()}</div>

        <div
          className="grid border border-white"
          style={{ gridTemplateColumns: `repeat(${board.length}, minmax(0, 1fr))` }}
        >
          {board.map((row, i) =>
            row.map((cell, j) => (
              <button
                key={`${i}-${j}`}
                onClick={() => handleClick(i, j)}
                className={`min-h-10 min-w-10 p-2 border border-white cursor-pointer ${
                  cell === "X" ? "text-red-400" : "text-green-400"
                }`}
              >
                {cell}
              </button>
            ))
          )}
        </div>

        {/* Người xem không cần nút chơi lại (server cũng không cho họ reset) */}
        {mySymbol && (
          <button onClick={() => socket.emit("reset")} className="border border-white rounded px-3 py-1 cursor-pointer">
            Chơi lại
          </button>
        )}
      </div>

      <PlayerCard symbol="O" status={statusOf("O")} label={labelOf("O")} isTurn={turn === "O" && !winner && bothSeated} />
    </div>
  );
}

export default App;