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

function App() {
  // Guest Profile
  const [guestName, setGuestName] = useState(
    localStorage.getItem("guestName") || "",
  );
  const [nameInput, setNameInput] = useState("");

  // Game States
  const [seats, setSeats] = useState(["human", "human", "human"]);
  const [roomNames, setRoomNames] = useState([]);
  const [game, setGame] = useState(null);
  const [pendingWildId, setPendingWildId] = useState(null);
  const [notice, setNotice] = useState("");
  const [revealed, setRevealed] = useState(false);

  // Online States
  const [roomCode, setRoomCode] = useState("");
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [isOnline, setIsOnline] = useState(false);
  const [mySeat, setMySeat] = useState(null);

  // Leaderboard States
  const [leaderboard, setLeaderboard] = useState([]);
  const [showLeaderboard, setShowLeaderboard] = useState(false);

  // Audio objects
  const playSound = new Audio(playSoundFile);
  const drawSound = new Audio(drawSoundFile);

  // Fetch Leaderboard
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
        console.error("Error fetching leaderboard:", err);
      }
    }

    fetchScores();
  }, [showLeaderboard]);

  // Real-time listener for Firebase updates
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

  // AI Turn Logic
  useEffect(() => {
    if (!game || game.winner !== null) return;
    if (seats[game.currentPlayer] === "human") return;

    const timer = setTimeout(() => {
      updateGame(takeAiTurn(game, seats[game.currentPlayer]));
    }, AI_DELAY_MS);
    return () => clearTimeout(timer);
  }, [game, seats]);

  // Save Score on Win
  useEffect(() => {
    if (game && game.winner !== null) {
      async function saveScore() {
        const winnerName =
          isOnline && roomNames[game.winner]
            ? roomNames[game.winner]
            : playerName(game.winner);

        // Don't save AI wins to the leaderboard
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
        } catch (err) {
          console.error("Failed to save score:", err);
        }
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
          background: "var(--table-green)",
        }}
      >
        <div
          style={{
            background: "rgba(0,0,0,0.5)",
            padding: "40px",
            borderRadius: "16px",
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            width: "320px",
          }}
        >
          <h1
            style={{
              margin: 0,
              textAlign: "center",
              color: "var(--uno-yellow)",
            }}
          >
            Color Clash
          </h1>
          <h2 style={{ margin: 0, textAlign: "center", fontSize: "20px" }}>
            Enter Your Name
          </h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (nameInput.trim()) {
                localStorage.setItem("guestName", nameInput.trim());
                setGuestName(nameInput.trim());
              }
            }}
            style={{ display: "flex", flexDirection: "column", gap: "12px" }}
          >
            <input
              type="text"
              placeholder="e.g., Shivam"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              style={{
                padding: "10px",
                fontSize: "16px",
                borderRadius: "8px",
                border: "none",
              }}
              maxLength={15}
            />
            <Button variant="success" type="submit">
              Start Playing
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
          padding: "30px 20px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "24px",
        }}
      >
        {/* Header & Profile */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
            maxWidth: "600px",
          }}
        >
          <h1 style={{ margin: 0 }}>Color Clash</h1>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span>
              Hi, <strong>{guestName}</strong>
            </span>
            <Button variant="primary" onClick={() => setShowLeaderboard(true)}>
              🏆 Leaderboard
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                localStorage.removeItem("guestName");
                setGuestName("");
                setNameInput("");
              }}
            >
              Change Name
            </Button>
          </div>
        </div>

        {/* Player Count */}
        <div style={{ textAlign: "center" }}>
          <h3 style={{ margin: "0 0 10px" }}>Number of players</h3>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: "8px",
            }}
          >
            {PLAYER_COUNTS.map((n) => (
              <Button
                key={n}
                variant={seats.length === n ? "success" : "secondary"}
                onClick={() => changePlayerCount(n)}
              >
                {n}
              </Button>
            ))}
          </div>
        </div>

        {/* Seats */}
        <div style={{ textAlign: "center" }}>
          <h3 style={{ margin: "0 0 10px" }}>Seats (click to change)</h3>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: "8px",
            }}
          >
            {seats.map((type, i) => (
              <Button
                key={i}
                variant={type === "human" ? "primary" : "secondary"}
                onClick={() => cycleSeat(i)}
              >
                {`${playerName(i)}: ${SEAT_LABELS[type]}`}
              </Button>
            ))}
          </div>
        </div>

        {/* Play Buttons */}
        <div style={{ display: "flex", gap: "12px", marginTop: "10px" }}>
          <Button variant="success" onClick={startGame}>
            Play Local
          </Button>
          <Button variant="secondary" onClick={createRoom}>
            Create Online Room
          </Button>
        </div>

        {/* Join Room */}
        <div
          style={{
            marginTop: "20px",
            padding: "20px",
            background: "rgba(0,0,0,0.2)",
            borderRadius: "12px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <h3 style={{ margin: 0 }}>Join a Room</h3>
          <input
            type="text"
            placeholder="Enter Code"
            value={joinCodeInput}
            onChange={(e) => setJoinCodeInput(e.target.value)}
            style={{
              padding: "10px",
              fontSize: "18px",
              textTransform: "uppercase",
              textAlign: "center",
              borderRadius: "8px",
              border: "none",
              width: "150px",
              fontWeight: "bold",
            }}
            maxLength={4}
          />
          <Button variant="primary" onClick={joinRoom}>
            Join Game
          </Button>
        </div>

        {notice && (
          <p style={{ color: "var(--uno-yellow)", margin: 0 }}>{notice}</p>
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
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              zIndex: 100,
            }}
          >
            <div
              style={{
                background: "var(--table-green)",
                padding: "30px",
                borderRadius: "16px",
                border: "2px solid var(--uno-yellow)",
                minWidth: "300px",
                display: "flex",
                flexDirection: "column",
                gap: "15px",
              }}
            >
              <h2
                style={{
                  margin: 0,
                  color: "var(--uno-yellow)",
                  textAlign: "center",
                }}
              >
                Top Players
              </h2>
              <table
                style={{
                  width: "100%",
                  textAlign: "left",
                  borderCollapse: "collapse",
                }}
              >
                <thead>
                  <tr
                    style={{ borderBottom: "2px solid rgba(255,255,255,0.3)" }}
                  >
                    <th style={{ padding: "8px" }}>Rank</th>
                    <th style={{ padding: "8px" }}>Player</th>
                    <th style={{ padding: "8px", textAlign: "right" }}>Wins</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.length === 0 && (
                    <tr>
                      <td
                        colSpan="3"
                        style={{ textAlign: "center", padding: "10px" }}
                      >
                        No scores yet!
                      </td>
                    </tr>
                  )}
                  {leaderboard.map((player, index) => (
                    <tr
                      key={player.name}
                      style={{
                        borderBottom: "1px solid rgba(255,255,255,0.1)",
                      }}
                    >
                      <td
                        style={{
                          padding: "8px",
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
                      </td>
                      <td style={{ padding: "8px", fontWeight: "bold" }}>
                        {player.name}
                      </td>
                      <td style={{ padding: "8px", textAlign: "right" }}>
                        {player.wins}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Button
                variant="danger"
                onClick={() => setShowLeaderboard(false)}
              >
                Close
              </Button>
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

    playSound.play(); // <-- Added sound here
    setPendingWildId(null);
    setNotice("");
    updateGame(playCard(game, card.id));
    setRevealed(false);
  }

  function chooseColor(color) {
    playSound.play(); // <-- Added sound here
    updateGame(playCard(game, pendingWildId, color));
    setPendingWildId(null);
    setNotice("");
    setRevealed(false);
  }

  function drawCard() {
    if (!humanTurn) return;
    drawSound.play(); // <-- Added sound here
    setPendingWildId(null);
    setNotice("");
    updateGame(drawForCurrentPlayer(game));
    setRevealed(false);
  }

  if (!isOnline && currentIsHuman && !revealed) {
    return (
      <div
        style={{
          padding: "60px 20px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "24px",
        }}
      >
        <h1 style={{ margin: 0 }}>Pass the device</h1>
        <h2 style={{ margin: 0 }}>{getPlayerName(current)}'s turn</h2>
        <Button variant="success" onClick={() => setRevealed(true)}>
          I'm ready
        </Button>
        <Button variant="secondary" onClick={backToSetup}>
          Exit
        </Button>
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
        padding: "30px 20px",
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        maxWidth: "900px", // <-- Added maxWidth for responsiveness
        margin: "0 auto",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <h1 style={{ margin: 0 }}>Color Clash</h1>
        {isOnline && (
          <div
            style={{
              background: "var(--uno-black)",
              padding: "10px 20px",
              borderRadius: "8px",
              border: "2px solid var(--uno-yellow)",
            }}
          >
            Room Code:{" "}
            <strong
              style={{ color: "var(--uno-yellow)", letterSpacing: "2px" }}
            >
              {roomCode}
            </strong>
          </div>
        )}
      </div>

      <div style={{ textAlign: "center" }}>
        <h2 style={{ margin: "0 0 8px" }}>{status}</h2>
        <p style={{ margin: 0 }}>{game.lastAction}</p>
        {notice && (
          <p style={{ margin: "8px 0 0", color: "var(--uno-yellow)" }}>
            {notice}
          </p>
        )}
      </div>

      <Table discard={top} currentColor={game.currentColor}>
        {game.hands.map((hand, index) => (
          <div className="seat" key={index}>
            <span>
              {getPlayerName(index)} ({SEAT_LABELS[seats[index]]}){" "}
              {!over && index === current ? " (turn)" : ""}
            </span>
            <Card faceDown />
            <span>{hand.length} cards</span>
          </div>
        ))}
      </Table>

      {!over && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <h3 style={{ margin: 0 }}>
            {isOnline
              ? myTurn
                ? "Your hand"
                : "Your hand (waiting)"
              : `${getPlayerName(current)}'s hand`}
          </h3>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: "10px",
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
                    opacity: playable ? 1 : 0.5,
                    transform:
                      pendingWildId === card.id ? "translateY(-10px)" : "none",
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
                  onClick={() => chooseColor(b.color)}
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
        <Button variant="primary" onClick={drawCard} disabled={!humanTurn}>
          Draw a card
        </Button>
        <Button variant="secondary" onClick={backToSetup}>
          Exit to Menu
        </Button>
      </div>
    </div>
  );
}

export default App;
