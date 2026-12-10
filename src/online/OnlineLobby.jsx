import { useEffect, useState } from "react";
import Button from "../components/Button";
import Card from "../components/Card";
import Table from "../components/Table";
import { canPlay, describeCard } from "../game/engine";
import { socket } from "./socket";

const MAX_NAME_LENGTH = 12;

const COLOR_BUTTONS = [
  { color: "red", label: "Red", variant: "danger" },
  { color: "yellow", label: "Yellow", variant: "primary" },
  { color: "green", label: "Green", variant: "success" },
  { color: "blue", label: "Blue", variant: "secondary" },
];

const inputStyle = {
  width: "220px",
  padding: "10px",
  borderRadius: "8px",
  border: "none",
  fontSize: "16px",
  textAlign: "center",
};

function isWild(card) {
  return card.type === "wild" || card.type === "wild4";
}

function OnlineLobby() {
  const [connected, setConnected] = useState(false);
  const [name, setName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [room, setRoom] = useState(null); // The room you're in: { code, players }, or null
  const [view, setView] = useState(null); // Your view of the running game, or null
  const [pendingWildId, setPendingWildId] = useState(null);
  const [message, setMessage] = useState(""); // Errors and notices

  useEffect(() => {
    setConnected(socket.connected);

    function onConnect() {
      setConnected(true);
    }
    function onDisconnect() {
      setConnected(false);
      setRoom(null);
      setView(null);
    }
    function onRoomUpdate(data) {
      setRoom(data);
    }
    function onGameState(data) {
      setView(data);
      setPendingWildId(null);
      setMessage("");
    }
    function onGameStopped({ reason }) {
      setView(null);
      setPendingWildId(null);
      setMessage(reason);
    }

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("roomUpdate", onRoomUpdate);
    socket.on("gameState", onGameState);
    socket.on("gameStopped", onGameStopped);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("roomUpdate", onRoomUpdate);
      socket.off("gameState", onGameState);
      socket.off("gameStopped", onGameStopped);
    };
  }, []);

  const me = room?.players.find((p) => p.id === socket.id);
  const isHost = Boolean(me?.isHost);
  const gameOver = view !== null && view.winner !== null;
  const myTurn = view !== null && !gameOver && view.currentPlayer === view.seat;

  function onAck(res) {
    if (!res.ok) setMessage(res.error);
  }

  function createRoom() {
    setMessage("");
    socket.emit("createRoom", { name }, onAck);
  }

  function joinRoom() {
    setMessage("");
    socket.emit("joinRoom", { code: joinCode, name }, onAck);
  }

  function leaveRoom() {
    socket.emit("leaveRoom", {}, () => {
      setRoom(null);
      setView(null);
      setPendingWildId(null);
      setMessage("");
    });
  }

  function startGame() {
    setMessage("");
    socket.emit("startGame", {}, onAck);
  }

  function sendPlay(cardId, color) {
    setPendingWildId(null);
    socket.emit("playCard", { cardId, color }, onAck);
  }

  function drawCard() {
    setMessage("");
    socket.emit("drawCard", {}, onAck);
  }

  function handleCardClick(card) {
    if (!myTurn) {
      setMessage("Wait for your turn.");
      return;
    }
    if (!canPlay(card, view.myHand, view.top, view.currentColor)) {
      setMessage(`${describeCard(card)} can't be played.`);
      return;
    }
    if (isWild(card)) {
      setPendingWildId(card.id);
      setMessage("Pick a colour.");
      return;
    }
    sendPlay(card.id, null);
  }

  let status = "";
  if (view) {
    if (gameOver) {
      status =
        view.winner === view.seat
          ? "You win!"
          : `${view.names[view.winner]} wins!`;
    } else if (myTurn) {
      status = "Your turn";
    } else {
      status = `Waiting for ${view.names[view.currentPlayer]}`;
    }
  }

  return (
    <div
      style={{
        padding: "30px 20px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: "24px",
        textAlign: "center",
      }}
    >
      <h1 style={{ margin: 0 }}>Color Clash Online</h1>

      <p style={{ margin: 0 }}>
        {connected
          ? "Connected to the server."
          : "Not connected. Check that the server is running."}
      </p>

      {message && (
        <p style={{ margin: 0, color: "var(--uno-yellow)" }}>{message}</p>
      )}

      {!room && (
        <>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "10px",
            }}
          >
            <h3 style={{ margin: 0 }}>Your name</h3>
            <input
              value={name}
              placeholder="Player"
              maxLength={MAX_NAME_LENGTH}
              onChange={(e) => setName(e.target.value)}
              style={inputStyle}
            />
          </div>

          <Button variant="success" onClick={createRoom} disabled={!connected}>
            Create room
          </Button>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "10px",
            }}
          >
            <h3 style={{ margin: 0 }}>Or join a room</h3>
            <input
              value={joinCode}
              placeholder="Room code"
              maxLength={4}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              style={{
                ...inputStyle,
                textTransform: "uppercase",
                letterSpacing: "4px",
              }}
            />
            <Button
              variant="primary"
              onClick={joinRoom}
              disabled={!connected || joinCode.length !== 4}
            >
              Join room
            </Button>
          </div>
        </>
      )}

      {room && !view && (
        <>
          <div>
            <h3 style={{ margin: 0 }}>Room code</h3>
            <div
              style={{
                fontSize: "48px",
                fontWeight: "bold",
                letterSpacing: "8px",
              }}
            >
              {room.code}
            </div>
            <p style={{ margin: "6px 0 0", fontSize: "14px" }}>
              Share this code with your friends.
            </p>
          </div>

          <div>
            <h3 style={{ margin: "0 0 8px" }}>
              Players ({room.players.length}/10)
            </h3>
            {room.players.map((p) => (
              <p key={p.id} style={{ margin: "4px 0", fontSize: "18px" }}>
                {p.name}
                {p.id === socket.id ? " (you)" : ""}
                {p.isHost ? " (host)" : ""}
              </p>
            ))}
          </div>

          {isHost ? (
            <>
              <Button
                variant="success"
                onClick={startGame}
                disabled={room.players.length < 2}
              >
                Start game
              </Button>
              {room.players.length < 2 && (
                <p style={{ margin: 0, fontSize: "14px" }}>
                  You need at least 2 players to start.
                </p>
              )}
            </>
          ) : (
            <p style={{ margin: 0 }}>Waiting for the host to start the game.</p>
          )}

          <Button variant="danger" onClick={leaveRoom}>
            Leave room
          </Button>
        </>
      )}

      {room && view && (
        <>
          <p style={{ margin: 0, fontSize: "14px" }}>Room {room.code}</p>

          <div>
            <h2 style={{ margin: "0 0 8px" }}>{status}</h2>
            <p style={{ margin: 0 }}>{view.lastAction}</p>
            <p style={{ margin: "4px 0 0", fontSize: "14px" }}>
              Draw pile: {view.drawCount} cards
            </p>
          </div>

          <Table discard={view.top} currentColor={view.currentColor}>
            {view.names.map((n, i) => (
              <div className="seat" key={i}>
                <span>
                  {n}
                  {i === view.seat ? " (you)" : ""}
                  {!gameOver && i === view.currentPlayer ? " (turn)" : ""}
                </span>
                <Card faceDown />
                <span>{view.handCounts[i]} cards</span>
              </div>
            ))}
          </Table>

          {gameOver &&
            (isHost ? (
              <Button variant="success" onClick={startGame}>
                Play again
              </Button>
            ) : (
              <p style={{ margin: 0 }}>
                Waiting for the host to start a new game.
              </p>
            ))}

          {!gameOver && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <h3 style={{ margin: 0 }}>Your hand</h3>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  gap: "10px",
                }}
              >
                {view.myHand.map((card) => {
                  const playable = canPlay(
                    card,
                    view.myHand,
                    view.top,
                    view.currentColor,
                  );
                  return (
                    <div
                      key={card.id}
                      onClick={() => handleCardClick(card)}
                      style={{
                        cursor: playable ? "pointer" : "not-allowed",
                        opacity: playable ? 1 : 0.5,
                        transform:
                          pendingWildId === card.id
                            ? "translateY(-10px)"
                            : "none",
                        transition: "transform 0.1s",
                      }}
                    >
                      <Card color={card.color} value={card.value} />
                    </div>
                  );
                })}
              </div>

              {pendingWildId !== null && (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    gap: "12px",
                  }}
                >
                  {COLOR_BUTTONS.map((b) => (
                    <Button
                      key={b.color}
                      variant={b.variant}
                      onClick={() => sendPlay(pendingWildId, b.color)}
                    >
                      {b.label}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: "12px",
            }}
          >
            <Button variant="primary" onClick={drawCard} disabled={!myTurn}>
              Draw a card
            </Button>
            <Button variant="danger" onClick={leaveRoom}>
              Leave room
            </Button>
          </div>
        </>
      )}

      <a href="/" style={{ color: "var(--text-light)" }}>
        Back to the local game
      </a>
    </div>
  );
}

export default OnlineLobby;
