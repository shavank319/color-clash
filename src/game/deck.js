const COLORS = ["red", "yellow", "green", "blue"];

// Builds the full 108-card UNO deck. Each card is an object with a unique id.
export function buildDeck() {
  const deck = [];
  let id = 0;

  const add = (color, value, type) => {
    deck.push({ id: id++, color, value, type });
  };

  for (const color of COLORS) {
    add(color, "0", "number");
    for (let n = 1; n <= 9; n++) {
      add(color, String(n), "number");
      add(color, String(n), "number");
    }
    for (let i = 0; i < 2; i++) {
      add(color, "Skip", "skip");
      add(color, "Rev", "reverse");
      add(color, "+2", "draw2");
    }
  }

  for (let i = 0; i < 4; i++) {
    add("black", "W", "wild");
    add("black", "+4", "wild4");
  }

  return deck;
}

// Returns a new shuffled copy of the deck using the Fisher-Yates method.
export function shuffle(deck) {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}
