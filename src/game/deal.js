// Deals 7 cards to each player, then starts the discard pile.
export function dealGame(deck, numPlayers, cardsPerPlayer = 7) {
  const drawPile = [...deck];
  const hands = Array.from({ length: numPlayers }, () => []);

  for (let round = 0; round < cardsPerPlayer; round++) {
    for (let p = 0; p < numPlayers; p++) {
      hands[p].push(drawPile.pop());
    }
  }

  // Wild cards can't start the discard pile, so move any wild to the bottom and try again.
  let top = drawPile.pop();
  while (top.type === "wild" || top.type === "wild4") {
    drawPile.unshift(top);
    top = drawPile.pop();
  }

  return { hands, drawPile, discardPile: [top] };
}
