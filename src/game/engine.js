import { buildDeck, shuffle } from "./deck.js";
import { dealGame } from "./deal.js";
import { drawCards } from "./draw.js";

const COLORS = ["red", "yellow", "green", "blue"];

// "Player 1", "Player 2", and so on. Index 0 is the first player.
export function playerName(index) {
  return `Player ${index + 1}`;
}

// A short description for messages, such as "Red 7" or "Wild Draw Four".
export function describeCard(card) {
  if (card.type === "wild") return "Wild";
  if (card.type === "wild4") return "Wild Draw Four";
  const name = card.color.charAt(0).toUpperCase() + card.color.slice(1);
  const label = card.type === "reverse" ? "Reverse" : card.value;
  return `${name} ${label}`;
}

// Checks whether a card can be played. It matches if it has the current colour
// or the same number or symbol as the top card. Wilds are always allowed,
// except Wild Draw Four when the hand has a card of the current colour.
export function canPlay(card, hand, topCard, currentColor) {
  if (card.type === "wild") return true;
  if (card.type === "wild4") return !hand.some((c) => c.color === currentColor);
  return card.color === currentColor || card.value === topCard.value;
}

// The seat that is `steps` places away from the current player, in the current direction.
function seatAfter(state, steps = 1) {
  const n = state.numPlayers;
  return (((state.currentPlayer + state.direction * steps) % n) + n) % n;
}

// Moves play on by `steps` seats.
function endTurn(state, steps = 1) {
  return { ...state, currentPlayer: seatAfter(state, steps) };
}

// Gives `count` cards from the draw pile to one player.
function giveCards(state, playerIndex, count) {
  const result = drawCards(state.drawPile, state.discardPile, count);
  const hands = state.hands.map((hand, i) =>
    i === playerIndex ? [...hand, ...result.drawn] : hand,
  );
  return {
    ...state,
    hands,
    drawPile: result.drawPile,
    discardPile: result.discardPile,
  };
}

// Applies what a played card does, then moves the turn on.
// Returns the new state and a note for the status message.
function applyEffect(state, card) {
  switch (card.type) {
    case "skip": {
      const skipped = seatAfter(state, 1);
      return {
        state: endTurn(state, 2),
        note: `${playerName(skipped)} is skipped.`,
      };
    }
    case "reverse": {
      const flipped = { ...state, direction: -state.direction };
      if (state.numPlayers === 2) {
        return {
          state: endTurn(flipped, 2),
          note: "Reverse acts as Skip with two players.",
        };
      }
      return { state: endTurn(flipped, 1), note: "Play direction reversed." };
    }
    case "draw2": {
      const victim = seatAfter(state, 1);
      const drawn = giveCards(state, victim, 2);
      return {
        state: endTurn(drawn, 2),
        note: `${playerName(victim)} draws 2 and is skipped.`,
      };
    }
    case "wild4": {
      const victim = seatAfter(state, 1);
      const drawn = giveCards(state, victim, 4);
      return {
        state: endTurn(drawn, 2),
        note: `${playerName(victim)} draws 4 and is skipped.`,
      };
    }
    default:
      return { state: endTurn(state, 1), note: "" };
  }
}

// Plays a card from the current player's hand. Wilds need a chosen colour.
// Returns the same state if the move isn't allowed.
export function playCard(state, cardId, chosenColor = null) {
  if (state.winner !== null) return state;

  const player = state.currentPlayer;
  const hand = state.hands[player];
  const card = hand.find((c) => c.id === cardId);
  const top = state.discardPile[state.discardPile.length - 1];

  if (!card || !canPlay(card, hand, top, state.currentColor)) return state;

  const isWild = card.type === "wild" || card.type === "wild4";
  if (isWild && !COLORS.includes(chosenColor)) return state;

  const newHand = hand.filter((c) => c.id !== cardId);
  const hands = state.hands.map((h, i) => (i === player ? newHand : h));
  const played = {
    ...state,
    hands,
    discardPile: [...state.discardPile, card],
    currentColor: isWild ? chosenColor : card.color,
  };

  if (newHand.length === 0) {
    return {
      ...played,
      winner: player,
      lastAction: `${playerName(player)} played ${describeCard(card)} and wins!`,
    };
  }

  const { state: next, note } = applyEffect(played, card);
  return {
    ...next,
    lastAction: [`${playerName(player)} played ${describeCard(card)}.`, note]
      .filter(Boolean)
      .join(" "),
  };
}

// The current player draws one card. Drawing ends their turn.
export function drawForCurrentPlayer(state) {
  if (state.winner !== null) return state;

  const player = state.currentPlayer;
  const drawn = giveCards(state, player, 1);
  return {
    ...endTurn(drawn, 1),
    lastAction: `${playerName(player)} drew a card.`,
  };
}

// Starts a new game: deals the hands, then applies the first card's effect.
export function createGame(numPlayers) {
  const { hands, drawPile, discardPile } = dealGame(
    shuffle(buildDeck()),
    numPlayers,
  );
  const start = discardPile[discardPile.length - 1];

  const base = {
    numPlayers,
    hands,
    drawPile,
    discardPile,
    currentPlayer: numPlayers - 1,
    direction: 1,
    currentColor: start.color,
    winner: null,
    lastAction: "",
  };

  const { state, note } = applyEffect(base, start);
  return {
    ...state,
    lastAction: ["Game started.", note].filter(Boolean).join(" "),
  };
}
