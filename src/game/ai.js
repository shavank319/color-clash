import { canPlay, playCard, drawForCurrentPlayer } from "./engine.js";

const COLORS = ["red", "yellow", "green", "blue"];

// The three difficulty levels. Pass one of these to takeAiTurn.
export const DIFFICULTIES = ["easy", "medium", "hard"];

function isWild(card) {
  return card.type === "wild" || card.type === "wild4";
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// Counts the coloured cards in a hand. Wilds are not counted.
function colourCounts(hand) {
  const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const card of hand) {
    if (counts[card.color] !== undefined) counts[card.color]++;
  }
  return counts;
}

// The colour the hand holds most of. Used when the AI plays a wild.
function bestColour(hand) {
  const counts = colourCounts(hand);
  return COLORS.reduce(
    (best, c) => (counts[c] > counts[best] ? c : best),
    COLORS[0],
  );
}

// Cards in the current player's hand that can be played right now.
function playableCards(state) {
  const hand = state.hands[state.currentPlayer];
  const top = state.discardPile[state.discardPile.length - 1];
  return hand.filter((card) => canPlay(card, hand, top, state.currentColor));
}

// Total cards held by every player except seat `me`.
function opponentCardTotal(hands, me) {
  return hands.reduce(
    (sum, hand, i) => (i === me ? sum : sum + hand.length),
    0,
  );
}

// EASY: plays a random legal card. Wilds get a random colour.
function chooseEasy(state, options) {
  const card = pickRandom(options);
  return { cardId: card.id, colour: isWild(card) ? pickRandom(COLORS) : null };
}

// MEDIUM: how much the AI wants to play each card. Higher is played first.
function mediumPriority(card) {
  switch (card.type) {
    case "skip":
    case "reverse":
    case "draw2":
      return 20; // action cards first, since they slow opponents down
    case "wild4":
      return -1; // only when nothing else is legal
    case "wild":
      return -2; // a last resort
    default:
      return Number(card.value); // number cards: highest first
  }
}

function chooseMedium(state, options) {
  const hand = state.hands[state.currentPlayer];
  const card = [...options].sort(
    (a, b) => mediumPriority(b) - mediumPriority(a),
  )[0];
  return { cardId: card.id, colour: isWild(card) ? bestColour(hand) : null };
}

// HARD: scores the result of a move for the AI at seat `me`. Higher is better.
// It starts from the Medium ranking, then adds a lookahead for opponents and the next turn.
function scoreHard(before, after, me, card) {
  if (after.winner === me) return 1000;

  // Start from the Medium ranking, so action cards and high numbers come first.
  let score = mediumPriority(card);

  // Making opponents draw cards is good for us.
  score +=
    2 *
    (opponentCardTotal(after.hands, me) - opponentCardTotal(before.hands, me));

  // Count the cards we could play on our next turn. The small weight means it only breaks close calls.
  const hand = after.hands[me];
  const playableNext = hand.filter((c) =>
    canPlay(c, hand, card, after.currentColor),
  ).length;
  score += playableNext;

  return score;
}

// HARD: tries every legal move (and every colour for wilds) through the real
// game engine, then keeps the move with the best score.
function chooseHard(state, options) {
  const me = state.currentPlayer;
  let best = null;

  for (const card of options) {
    const colours = isWild(card) ? COLORS : [null];
    for (const colour of colours) {
      const after = playCard(state, card.id, colour);
      const score = scoreHard(state, after, me, card);
      if (best === null || score > best.score) {
        best = { cardId: card.id, colour, score };
      }
    }
  }

  return best;
}

const CHOOSERS = { easy: chooseEasy, medium: chooseMedium, hard: chooseHard };

// Makes one move for the current player (an AI seat). Returns the updated game state.
// If the AI has no legal card, it draws instead.
export function takeAiTurn(state, difficulty = "easy") {
  if (state.winner !== null) return state;

  const options = playableCards(state);
  if (options.length === 0) return drawForCurrentPlayer(state);

  const choose = CHOOSERS[difficulty] ?? chooseEasy;
  const move = choose(state, options);
  return playCard(state, move.cardId, move.colour);
}
