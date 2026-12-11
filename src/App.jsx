import playSoundFile from "./assets/play.mp3";
import drawSoundFile from "./assets/draw.mp3";

import { useEffect, useState } from "react";
import Table from "./components/Table";
import Card from "./components/Card";
import Button from "./components/Button";
import {
  createGame,
  playCard,
  drawForCurrentPlayer,
  canPlay,
  describeCard,
  playerName,
} from "./game/engine";
import { takeAiTurn } from "./game/ai";
import { db } from "./firebase";
import {
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  increment,
} from "firebase/firestore";

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 10;
const AI_DELAY_MS = 900;

const SEAT_TYPES = ["human", "easy", "medium", "hard"];
const SEAT_LABELS = {
  human: "Human",
  easy: "Easy AI",
  medium: "Medium AI",
  hard: "Hard AI",
};

const COLOR_BUTTONS = [
  { color: "red", label: "Red", variant: "danger" },
  { color: "yellow", label: "Yellow", variant: "primary" },
  { color: "green", label: "Green", variant: "success" },
  { color: "blue", label: "Blue", variant: "secondary" },
];

const PLAYER_COUNTS = Array.from(
  { length: MAX_PLAYERS - MIN_PLAYERS + 1 },
  (_, i) => MIN_PLAYERS + i,
);

function isWild(card) {
  return card.type === "wild" || card.type === "wild4";
}

function generateRoomCode() {
  return Math.random().toString(36).substring(2, 6).toUpperCase();
}

// Reusable Glass Panel style
const glassStyle = {
  background: "rgba(0, 0, 0, 0.4)",
  backdropFilter: "blur(10px)",
  border: "1px solid rgba(255, 255, 255, 0.1)",
  borderRadius: "24px",
  padding: "30px",
  boxShadow: "0 8px 32px 0 rgba(0, 0, 0, 0.3)",
};

function App() {
  const [guestName, setGuestName] = useState(
    localStorage.getItem("guestName") || "",
  );
  const [nameInput, setNameInput] = useState("");

  const [seats, setSeats] = useState(["human", "human", "human"]);
  const [roomNames, setRoomNames] = useState([]);
  const [game, setGame] = useState(null);
  const [pendingWildId, setPendingWildId] = useState(null);
  const [notice, setNotice] = useState("");
  const [revealed, setRevealed] = useState(false);

  const [roomCode, setRoomCode] = useState("");
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [isOnline, setIsOnline] = useState(false);
  const [mySeat, setMySeat] = useState(null);

  const [leaderboard, setLeaderboard] = useState([]);
  const [showLeaderboard, setShowLeaderboard] = useState(false);

  const playSound = new Audio(playSoundFile);
  const drawSound = new Audio(drawSoundFile);

  useEffect(() => {
    if (!showLeaderboard) return;
    async function fetchScores() {
      try {
        const q = query(
          collection(db, "scores"),
          orderBy("wins", "desc"),
          limit(10),
        );
        const querySnapshot = await getDocs(q);
        const scores = [];
        querySnapshot.forEach((doc) => scores.push(doc.data()));
        setLeaderboard(scores);
      } catch (err) {
        console.error(err);
      }
    }
    fetchScores();
  }, [showLeaderboard]);

  useEffect(() => {
    if (!isOnline || !roomCode) return;
    const unsubscribe = onSnapshot(doc(db, "rooms", roomCode), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setGame(data.gameState);
        setRoomNames(data.playerNames || []);
      }
    });
    return () => unsubscribe();
  }, [isOnline, roomCode]);

  useEffect(() => {
    if (!game || game.winner !== null) return;
    if (seats[game.currentPlayer] === "human") return;
    const timer = setTimeout(() => {
      updateGame(takeAiTurn(game, seats[game.currentPlayer]));
    }, AI_DELAY_MS);
    return () => clearTimeout(timer);
  }, [game, seats]);

  useEffect(() => {
    if (game && game.winner !== null) {
      async function saveScore() {
        const winnerName =
          isOnline && roomNames[game.winner]
            ? roomNames[game.winner]
            : playerName(game.winner);
        if (SEAT_LABELS[seats[game.winner]] !== "Human") return;
        try {
          const scoreDocRef = doc(db, "scores", winnerName.toLowerCase());
          const scoreDoc = await getDoc(scoreDocRef);
          if (scoreDoc.exists()) {
            await setDoc(
              scoreDocRef,
              { name: winnerName, wins: increment(1) },
              { merge: true },
            );
          } else {
            await setDoc(scoreDocRef, { name: winnerName, wins: 1 });
          }
        } catch (err) {}
      }
      saveScore();
    }
  }, [game?.winner]);

  function updateGame(newGameState) {
    setGame(newGameState);
    if (isOnline && roomCode) {
      setDoc(
        doc(db, "rooms", roomCode),
        { seats, gameState: newGameState },
        { merge: true },
      );
    }
  }

  function changePlayerCount(count) {
    setSeats((prev) =>
      Array.from({ length: count }, (_, i) => prev[i] ?? "human"),
    );
  }

  function cycleSeat(index) {
    setSeats((prev) =>
      prev.map((type, i) =>
        i === index
          ? SEAT_TYPES[(SEAT_TYPES.indexOf(type) + 1) % SEAT_TYPES.length]
          : type,
      ),
    );
  }

  function startGame() {
    setGame(createGame(seats.length));
    setPendingWildId(null);
    setNotice("");
    setRevealed(false);
    setIsOnline(false);
    setMySeat(null);
  }

  function backToSetup() {
    setGame(null);
    setPendingWildId(null);
    setNotice("");
    setRevealed(false);
    setRoomCode("");
    setIsOnline(false);
    setMySeat(null);
    setRoomNames([]);
  }

  async function createRoom() {
    const newCode = generateRoomCode();
    const newGameState = createGame(seats.length);
    const myName = guestName || "Player 1";
    const initialNames = seats.map((_, i) =>
      i === 0 ? myName : `Player ${i + 1}`,
    );
    try {
      await setDoc(doc(db, "rooms", newCode), {
        seats,
        playerNames: initialNames,
        gameState: newGameState,
        createdAt: new Date(),
      });
      setRoomCode(newCode);
      setGame(newGameState);
      setMySeat(0);
      setIsOnline(true);
      setRoomNames(initialNames);
    } catch (error) {
      setNotice("Failed to create room.");
    }
  }

  async function joinRoom() {
    if (joinCodeInput.length < 4) return setNotice("Enter a valid code.");
    try {
      const roomRef = doc(db, "rooms", joinCodeInput.toUpperCase());
      const roomSnap = await getDoc(roomRef);
      if (roomSnap.exists()) {
        const data = roomSnap.data();
        let assignedSeat = -1;
        for (let i = 1; i < data.seats.length; i++) {
          if (
            data.seats[i] === "human" &&
            (!data.playerNames ||
              !data.playerNames[i] ||
              data.playerNames[i].includes("Player "))
          ) {
            assignedSeat = i;
            break;
          }
        }
        if (assignedSeat === -1) return setNotice("Room is full!");
        const updatedNames = [...(data.playerNames || [])];
        updatedNames[assignedSeat] = guestName || `Player ${assignedSeat + 1}`;
        await setDoc(roomRef, { playerNames: updatedNames }, { merge: true });
        setSeats(data.seats);
        setGame(data.gameState);
        setRoomCode(joinCodeInput.toUpperCase());
        setMySeat(assignedSeat);
        setIsOnline(true);
        setNotice("");
        setRoomNames(updatedNames);
      } else {
        setNotice("Room not found.");
      }
    } catch (error) {
      setNotice("Failed to join room.");
    }
  }

  // --- GUEST PROFILE SCREEN ---
  if (!guestName) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "100vh",
          padding: "20px",
        }}
      >
        <div
          style={{
            ...glassStyle,
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            width: "100%",
            maxWidth: "400px",
            textAlign: "center",
          }}
        >
          <h1
            style={{
              margin: 0,
              fontSize: "36px",
              color: "var(--uno-yellow)",
              textShadow: "0 2px 10px rgba(253,216,53,0.3)",
            }}
          >
            COLOR CLASH
          </h1>
          <p style={{ margin: 0, opacity: 0.8 }}>
            Welcome to the ultimate card game.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (nameInput.trim()) {
                localStorage.setItem("guestName", nameInput.trim());
                setGuestName(nameInput.trim());
              }
            }}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "16px",
              marginTop: "10px",
            }}
          >
            <input
              type="text"
              placeholder="What's your name?"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              style={{
                padding: "15px",
                fontSize: "16px",
                borderRadius: "12px",
                border: "2px solid rgba(255,255,255,0.2)",
                background: "rgba(255,255,255,0.05)",
                color: "white",
                outline: "none",
                textAlign: "center",
              }}
              maxLength={15}
            />
            <Button
              variant="success"
              type="submit"
              style={{
                padding: "15px",
                fontSize: "18px",
                borderRadius: "12px",
                fontWeight: "bold",
              }}
            >
              Enter the Game
            </Button>
          </form>
        </div>
      </div>
    );
  }

  // --- SETUP SCREEN ---
  if (!game) {
    return (
      <div
        style={{
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "20px",
          minHeight: "100vh",
        }}
      >
        {/* Header */}
        <div
          style={{
            ...glassStyle,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
            maxWidth: "800px",
            padding: "15px 30px",
            borderRadius: "100px",
          }}
        >
          <h1
            style={{
              margin: 0,
              fontSize: "28px",
              color: "var(--uno-yellow)",
              letterSpacing: "1px",
            }}
          >
            COLOR CLASH
          </h1>
          <div style={{ display: "flex", alignItems: "center", gap: "15px" }}>
            <span style={{ fontSize: "16px", opacity: 0.9 }}>
              Hi, <strong>{guestName}</strong>
            </span>
            <button
              onClick={() => setShowLeaderboard(true)}
              style={{
                background: "transparent",
                border: "none",
                color: "white",
                fontSize: "20px",
                cursor: "pointer",
                transition: "transform 0.2s",
              }}
              title="Leaderboard"
            >
              🏆
            </button>
            <button
              onClick={() => {
                localStorage.removeItem("guestName");
                setGuestName("");
                setNameInput("");
              }}
              style={{
                background: "transparent",
                border: "none",
                color: "white",
                fontSize: "20px",
                cursor: "pointer",
                transition: "transform 0.2s",
              }}
              title="Change Name"
            >
              🚪
            </button>
          </div>
        </div>

        {/* Main Content Area */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "20px",
            width: "100%",
            maxWidth: "800px",
          }}
        >
          {/* Settings Panel */}
          <div
            style={{
              ...glassStyle,
              flex: "1 1 400px",
              display: "flex",
              flexDirection: "column",
              gap: "25px",
            }}
          >
            <div>
              <h3
                style={{
                  margin: "0 0 15px 0",
                  fontSize: "18px",
                  color: "rgba(255,255,255,0.7)",
                  textTransform: "uppercase",
                  letterSpacing: "1px",
                }}
              >
                Players
              </h3>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                {PLAYER_COUNTS.map((n) => (
                  <Button
                    key={n}
                    variant={seats.length === n ? "primary" : "secondary"}
                    onClick={() => changePlayerCount(n)}
                    style={{
                      padding: "8px 16px",
                      borderRadius: "8px",
                      fontSize: "14px",
                    }}
                  >
                    {n}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <h3
                style={{
                  margin: "0 0 15px 0",
                  fontSize: "18px",
                  color: "rgba(255,255,255,0.7)",
                  textTransform: "uppercase",
                  letterSpacing: "1px",
                }}
              >
                Seats
              </h3>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                }}
              >
                {seats.map((type, i) => (
                  <div
                    key={i}
                    onClick={() => cycleSeat(i)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "12px 20px",
                      background: "rgba(255,255,255,0.05)",
                      borderRadius: "12px",
                      cursor: "pointer",
                      border: "1px solid rgba(255,255,255,0.1)",
                      transition: "background 0.2s",
                    }}
                  >
                    <span style={{ fontWeight: "bold" }}>Player {i + 1}</span>
                    <span
                      style={{
                        color: type === "human" ? "#4ade80" : "#60a5fa",
                        fontWeight: "bold",
                      }}
                    >
                      {SEAT_LABELS[type]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Action Panel */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "20px",
              flex: "1 1 300px",
            }}
          >
            <div
              style={{
                ...glassStyle,
                display: "flex",
                flexDirection: "column",
                gap: "15px",
              }}
            >
              <h3
                style={{
                  margin: 0,
                  fontSize: "18px",
                  color: "rgba(255,255,255,0.7)",
                  textTransform: "uppercase",
                  letterSpacing: "1px",
                  textAlign: "center",
                }}
              >
                Play Game
              </h3>
              <Button
                variant="success"
                onClick={startGame}
                style={{
                  padding: "15px",
                  borderRadius: "12px",
                  fontSize: "16px",
                }}
              >
                Local Multiplayer
              </Button>
              <Button
                variant="secondary"
                onClick={createRoom}
                style={{
                  padding: "15px",
                  borderRadius: "12px",
                  fontSize: "16px",
                  background: "#3b82f6",
                }}
              >
                Create Online Room
              </Button>
            </div>

            <div
              style={{
                ...glassStyle,
                display: "flex",
                flexDirection: "column",
                gap: "15px",
              }}
            >
              <h3
                style={{
                  margin: 0,
                  fontSize: "18px",
                  color: "rgba(255,255,255,0.7)",
                  textTransform: "uppercase",
                  letterSpacing: "1px",
                  textAlign: "center",
                }}
              >
                Join Online
              </h3>
              <input
                type="text"
                placeholder="ENTER CODE"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value)}
                maxLength={4}
                style={{
                  padding: "15px",
                  fontSize: "20px",
                  letterSpacing: "4px",
                  textTransform: "uppercase",
                  textAlign: "center",
                  borderRadius: "12px",
                  border: "2px solid rgba(255,255,255,0.1)",
                  background: "rgba(0,0,0,0.2)",
                  color: "white",
                  fontWeight: "bold",
                  outline: "none",
                }}
              />
              <Button
                variant="primary"
                onClick={joinRoom}
                style={{
                  padding: "15px",
                  borderRadius: "12px",
                  fontSize: "16px",
                }}
              >
                Join Game
              </Button>
            </div>
          </div>
        </div>

        {notice && (
          <p
            style={{
              color: "var(--uno-yellow)",
              margin: 0,
              background: "rgba(0,0,0,0.5)",
              padding: "10px 20px",
              borderRadius: "20px",
            }}
          >
            {notice}
          </p>
        )}

        {/* LEADERBOARD MODAL */}
        {showLeaderboard && (
          <div
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: "rgba(0,0,0,0.8)",
              backdropFilter: "blur(5px)",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              zIndex: 100,
              padding: "20px",
            }}
          >
            <div
              style={{
                ...glassStyle,
                width: "100%",
                maxWidth: "400px",
                display: "flex",
                flexDirection: "column",
                gap: "20px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <h2
                  style={{
                    margin: 0,
                    color: "var(--uno-yellow)",
                    fontSize: "24px",
                  }}
                >
                  Top Players
                </h2>
                <button
                  onClick={() => setShowLeaderboard(false)}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "white",
                    fontSize: "24px",
                    cursor: "pointer",
                  }}
                >
                  ✕
                </button>
              </div>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                }}
              >
                {leaderboard.length === 0 && (
                  <p style={{ textAlign: "center", opacity: 0.5 }}>
                    No scores yet. Be the first!
                  </p>
                )}
                {leaderboard.map((player, index) => (
                  <div
                    key={player.name}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "12px 15px",
                      background:
                        index === 0
                          ? "rgba(253,216,53,0.2)"
                          : "rgba(255,255,255,0.05)",
                      borderRadius: "10px",
                      border:
                        index === 0
                          ? "1px solid rgba(253,216,53,0.4)"
                          : "1px solid transparent",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "15px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "18px",
                          fontWeight: "bold",
                          color:
                            index === 0
                              ? "gold"
                              : index === 1
                                ? "silver"
                                : index === 2
                                  ? "#cd7f32"
                                  : "white",
                        }}
                      >
                        #{index + 1}
                      </span>
                      <span style={{ fontWeight: "bold" }}>{player.name}</span>
                    </div>
                    <span
                      style={{ fontWeight: "bold", color: "var(--uno-yellow)" }}
                    >
                      {player.wins} W
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- GAME SCREEN ---
  const over = game.winner !== null;
  const current = game.currentPlayer;
  const myTurn = isOnline ? current === mySeat : true;
  const currentIsHuman = !over && seats[current] === "human";
  const humanTurn = currentIsHuman && myTurn && revealed;
  const top = game.discardPile[game.discardPile.length - 1];
  const displayHand = isOnline ? game.hands[mySeat ?? 0] : game.hands[current];
  const getPlayerName = (index) =>
    isOnline && roomNames[index] ? roomNames[index] : playerName(index);

  function handleCardClick(card) {
    if (over) return;
    if (!humanTurn) return setNotice("Wait for your turn.");
    if (!canPlay(card, displayHand, top, game.currentColor))
      return setNotice(`${describeCard(card)} can't be played.`);
    if (isWild(card)) return setPendingWildId(card.id);
    playSound.play();
    setPendingWildId(null);
    setNotice("");
    updateGame(playCard(game, card.id));
    setRevealed(false);
  }

  function chooseColor(color) {
    playSound.play();
    updateGame(playCard(game, pendingWildId, color));
    setPendingWildId(null);
    setNotice("");
    setRevealed(false);
  }

  function drawCard() {
    if (!humanTurn) return;
    drawSound.play();
    setPendingWildId(null);
    setNotice("");
    updateGame(drawForCurrentPlayer(game));
    setRevealed(false);
  }

  if (!isOnline && currentIsHuman && !revealed) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100vh",
          gap: "20px",
          padding: "20px",
        }}
      >
        <div
          style={{
            ...glassStyle,
            textAlign: "center",
            maxWidth: "400px",
            display: "flex",
            flexDirection: "column",
            gap: "20px",
          }}
        >
          <h1
            style={{ margin: 0, fontSize: "28px", color: "var(--uno-yellow)" }}
          >
            Pass the Device
          </h1>
          <p style={{ margin: 0, fontSize: "18px", opacity: 0.8 }}>
            Hand the phone/computer to:
          </p>
          <h2 style={{ margin: 0, fontSize: "32px" }}>
            {getPlayerName(current)}
          </h2>
          <Button
            variant="success"
            onClick={() => setRevealed(true)}
            style={{
              padding: "15px",
              borderRadius: "12px",
              fontSize: "18px",
              marginTop: "10px",
            }}
          >
            I'm Ready
          </Button>
          <Button
            variant="danger"
            onClick={backToSetup}
            style={{
              padding: "10px",
              borderRadius: "12px",
              fontSize: "14px",
              background: "transparent",
              border: "1px solid #ff8a80",
              color: "#ff8a80",
            }}
          >
            Exit to Menu
          </Button>
        </div>
      </div>
    );
  }

  let status;
  if (over) status = `${getPlayerName(game.winner)} wins!`;
  else if (isOnline)
    status = myTurn ? "Your turn!" : `Waiting for ${getPlayerName(current)}...`;
  else
    status = humanTurn
      ? `${getPlayerName(current)}'s turn`
      : `${getPlayerName(current)} (${SEAT_LABELS[seats[current]]}) is playing...`;

  return (
    <div
      style={{
        padding: "20px",
        display: "flex",
        flexDirection: "column",
        gap: "20px",
        maxWidth: "1000px",
        margin: "0 auto",
        minHeight: "100vh",
      }}
    >
      {/* Top Bar */}
      <div
        style={{
          ...glassStyle,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "15px 25px",
          borderRadius: "20px",
        }}
      >
        <h1 style={{ margin: 0, fontSize: "24px", color: "var(--uno-yellow)" }}>
          Color Clash
        </h1>
        <div style={{ display: "flex", gap: "15px", alignItems: "center" }}>
          {isOnline && (
            <div
              style={{
                background: "rgba(0,0,0,0.4)",
                padding: "8px 16px",
                borderRadius: "10px",
                border: "1px solid rgba(253,216,53,0.3)",
              }}
            >
              Code:{" "}
              <strong
                style={{ color: "var(--uno-yellow)", letterSpacing: "1px" }}
              >
                {roomCode}
              </strong>
            </div>
          )}
        </div>
      </div>

      {/* Status Board */}
      <div style={{ textAlign: "center", padding: "10px" }}>
        <h2
          style={{
            margin: "0 0 8px",
            fontSize: "28px",
            textShadow: "0 2px 4px rgba(0,0,0,0.5)",
          }}
        >
          {status}
        </h2>
        <p style={{ margin: 0, fontSize: "16px", opacity: 0.8 }}>
          {game.lastAction}
        </p>
        {notice && (
          <p
            style={{
              margin: "10px 0 0",
              color: "var(--uno-yellow)",
              fontWeight: "bold",
              background: "rgba(0,0,0,0.5)",
              display: "inline-block",
              padding: "5px 15px",
              borderRadius: "20px",
            }}
          >
            {notice}
          </p>
        )}
      </div>

      {/* The Table */}
      <Table discard={top} currentColor={game.currentColor}>
        {game.hands.map((hand, index) => (
          <div className="seat" key={index}>
            <span>{getPlayerName(index)}</span>
            <Card faceDown />
            <span style={{ fontSize: "14px", opacity: 0.8 }}>
              {hand.length} cards
            </span>
          </div>
        ))}
      </Table>

      {/* Hand Area */}
      {!over && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "15px",
            marginTop: "10px",
          }}
        >
          <h3
            style={{
              margin: 0,
              fontSize: "18px",
              color: "rgba(255,255,255,0.7)",
              letterSpacing: "1px",
              textTransform: "uppercase",
            }}
          >
            {isOnline
              ? myTurn
                ? "Your Hand"
                : "Waiting..."
              : `${getPlayerName(current)}'s Hand`}
          </h3>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: "12px",
            }}
          >
            {displayHand.map((card) => {
              const playable =
                humanTurn && canPlay(card, displayHand, top, game.currentColor);
              return (
                <div
                  key={card.id}
                  onClick={() => handleCardClick(card)}
                  style={{
                    cursor: playable ? "pointer" : "not-allowed",
                    opacity: playable ? 1 : 0.4,
                    transform:
                      pendingWildId === card.id ? "translateY(-15px)" : "none",
                    transition: "all 0.2s ease",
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
                ...glassStyle,
                padding: "15px 25px",
                display: "flex",
                gap: "10px",
                marginTop: "10px",
              }}
            >
              <span
                style={{
                  alignSelf: "center",
                  marginRight: "10px",
                  fontWeight: "bold",
                }}
              >
                Pick Color:
              </span>
              {COLOR_BUTTONS.map((b) => (
                <Button
                  key={b.color}
                  variant={b.variant}
                  onClick={() => chooseColor(b.color)}
                  style={{ padding: "10px 20px" }}
                >
                  {b.label}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Action Buttons */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "15px",
          marginTop: "10px",
        }}
      >
        <Button
          variant="primary"
          onClick={drawCard}
          disabled={!humanTurn}
          style={{
            padding: "12px 30px",
            borderRadius: "30px",
            fontSize: "16px",
          }}
        >
          Draw a Card
        </Button>
        <Button
          variant="secondary"
          onClick={backToSetup}
          style={{
            padding: "12px 30px",
            borderRadius: "30px",
            fontSize: "16px",
            background: "transparent",
            border: "1px solid rgba(255,255,255,0.3)",
          }}
        >
          Exit
        </Button>
      </div>
    </div>
  );
}

export default App;
