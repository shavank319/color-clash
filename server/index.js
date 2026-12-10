import { createServer } from "http";
import { Server } from "socket.io";
import {
  createGame,
  playCard,
  drawForCurrentPlayer,
} from "../src/game/engine.js";

const PORT = 3001;
const MAX_PLAYERS = 10;
const MAX_NAME_LENGTH = 12;
// Letters and digits without look-alikes (no O, 0, I or 1), so codes are easy to read aloud.
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

// Every open room, keyed by its code.
const rooms = new Map();

function makeRoomCode() {
  let code;
  do {
    code = "";
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
  } while (rooms.has(code));
  return code;
}

function cleanName(name) {
  return (
    String(name ?? "")
      .trim()
      .slice(0, MAX_NAME_LENGTH) || "Player"
  );
}

function reply(ack, data) {
  if (typeof ack === "function") ack(data);
}

function currentRoom(socket) {
  return rooms.get(socket.data.roomCode) ?? null;
}

function seatOf(room, socketId) {
  return room.players.findIndex((p) => p.id === socketId);
}

// The room information that every player in the room receives.
function roomView(room) {
  return {
    code: room.code,
    players: room.players.map((p, seat) => ({
      id: p.id,
      seat,
      name: p.name,
      isHost: p.id === room.hostId,
    })),
  };
}

function sendRoomUpdate(io, room) {
  io.to(room.code).emit("roomUpdate", roomView(room));
}

// Replaces "Player 2" in engine messages with that seat's name.
function withNames(text, room) {
  return text.replace(/Player (\d+)/g, (match, n) => {
    const player = room.players[Number(n) - 1];
    return player ? player.name : match;
  });
}

// What one player is allowed to see. Other hands are sent only as card counts,
// and the draw pile is sent only as a size, so nobody can see the cards to come.
function gameViewFor(room, seat) {
  const game = room.game;
  return {
    seat,
    names: room.players.map((p) => p.name),
    myHand: game.hands[seat],
    handCounts: game.hands.map((h) => h.length),
    top: game.discardPile[game.discardPile.length - 1],
    drawCount: game.drawPile.length,
    currentPlayer: game.currentPlayer,
    currentColor: game.currentColor,
    winner: game.winner,
    lastAction: withNames(game.lastAction, room),
  };
}

// Each player gets their own view. Every socket receives a different message.
function sendGameState(io, room) {
  room.players.forEach((p, seat) => {
    io.to(p.id).emit("gameState", gameViewFor(room, seat));
  });
}

function afterMove(io, room) {
  console.log(`Room ${room.code}: ${withNames(room.game.lastAction, room)}`);
  sendGameState(io, room);
}

// Ends the running game, if there is one, and tells everyone still in the room.
function clearGame(io, room, reason) {
  if (!room.game) return;
  const inProgress = room.game.winner === null;
  room.game = null;
  io.to(room.code).emit("gameStopped", { reason: inProgress ? reason : "" });
}

// Removes a player from their current room. Deletes the room when it becomes empty.
function leaveCurrentRoom(io, socket) {
  const code = socket.data.roomCode;
  if (!code) return;

  socket.leave(code);
  socket.data.roomCode = null;

  const room = rooms.get(code);
  if (!room) return;

  const leaver = room.players.find((p) => p.id === socket.id);
  room.players = room.players.filter((p) => p.id !== socket.id);

  if (room.players.length === 0) {
    rooms.delete(code);
    console.log(`Room ${code} closed`);
    return;
  }

  // If the host left, the next player in the list becomes host.
  if (room.hostId === socket.id) {
    room.hostId = room.players[0].id;
  }

  clearGame(
    io,
    room,
    `${leaver?.name ?? "A player"} left, so the game was stopped.`,
  );
  sendRoomUpdate(io, room);
}

// Returns an error message if this socket can't act right now, or null if it can.
function checkTurn(room, socket) {
  if (!room || !room.game) return "No game is in progress.";
  if (room.game.winner !== null) return "The game is over.";
  if (seatOf(room, socket.id) !== room.game.currentPlayer)
    return "It is not your turn.";
  return null;
}

const httpServer = createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("Color Clash server is running.");
});

const io = new Server(httpServer, {
  cors: { origin: "*" }, // lets the React app on port 5173 connect during development
});

io.on("connection", (socket) => {
  console.log(`Connected: ${socket.id}`);

  socket.on("createRoom", (data, ack) => {
    leaveCurrentRoom(io, socket);

    const code = makeRoomCode();
    const room = {
      code,
      hostId: socket.id,
      players: [{ id: socket.id, name: cleanName(data?.name) }],
      game: null,
    };
    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;

    console.log(`Room ${code} created`);
    reply(ack, { ok: true, code });
    sendRoomUpdate(io, room);
  });

  socket.on("joinRoom", (data, ack) => {
    const code = String(data?.code ?? "")
      .trim()
      .toUpperCase();
    const room = rooms.get(code);

    if (!room) {
      return reply(ack, { ok: false, error: "No room has that code." });
    }
    if (socket.data.roomCode === code) {
      return reply(ack, { ok: true, code }); // already in this room
    }
    if (room.game && room.game.winner === null) {
      return reply(ack, {
        ok: false,
        error: "A game is in progress. Wait for it to finish.",
      });
    }
    if (room.players.length >= MAX_PLAYERS) {
      return reply(ack, { ok: false, error: "That room is full." });
    }

    leaveCurrentRoom(io, socket);
    clearGame(io, room, ""); // a finished game ends when someone new joins

    room.players.push({ id: socket.id, name: cleanName(data?.name) });
    socket.join(code);
    socket.data.roomCode = code;

    console.log(`${socket.id} joined room ${code}`);
    reply(ack, { ok: true, code });
    sendRoomUpdate(io, room);
  });

  socket.on("leaveRoom", (_data, ack) => {
    leaveCurrentRoom(io, socket);
    reply(ack, { ok: true });
  });

  socket.on("startGame", (_data, ack) => {
    const room = currentRoom(socket);
    if (!room)
      return reply(ack, { ok: false, error: "You are not in a room." });
    if (room.hostId !== socket.id) {
      return reply(ack, {
        ok: false,
        error: "Only the host can start the game.",
      });
    }
    if (room.players.length < 2) {
      return reply(ack, {
        ok: false,
        error: "You need at least 2 players to start.",
      });
    }
    if (room.game && room.game.winner === null) {
      return reply(ack, { ok: false, error: "A game is already in progress." });
    }

    room.game = createGame(room.players.length);
    console.log(
      `Game started in room ${room.code} with ${room.players.length} players`,
    );
    reply(ack, { ok: true });
    afterMove(io, room);
  });

  socket.on("playCard", (data, ack) => {
    const room = currentRoom(socket);
    const problem = checkTurn(room, socket);
    if (problem) return reply(ack, { ok: false, error: problem });

    const before = room.game;
    const after = playCard(before, data?.cardId, data?.color ?? null);
    if (after === before) {
      return reply(ack, { ok: false, error: "That card can't be played." });
    }

    room.game = after;
    reply(ack, { ok: true });
    afterMove(io, room);
  });

  socket.on("drawCard", (_data, ack) => {
    const room = currentRoom(socket);
    const problem = checkTurn(room, socket);
    if (problem) return reply(ack, { ok: false, error: problem });

    room.game = drawForCurrentPlayer(room.game);
    reply(ack, { ok: true });
    afterMove(io, room);
  });

  socket.on("disconnect", () => {
    leaveCurrentRoom(io, socket);
    console.log(`Disconnected: ${socket.id}`);
  });
});

httpServer.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
