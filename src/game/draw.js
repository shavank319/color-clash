import { shuffle } from "./deck.js";

// If the draw pile is empty, shuffles the discard pile (keeping its top card) into a new draw pile.
function refillDrawPile(drawPile, discardPile) {
  if (drawPile.length > 0) {
    return { drawPile, discardPile };
  }
  const top = discardPile[discardPile.length - 1];
  const rest = discardPile.slice(0, -1);
  return { drawPile: shuffle(rest), discardPile: [top] };
}

// Draws `count` cards from the top of the draw pile. Returns the drawn cards and the updated piles.
export function drawCards(drawPile, discardPile, count = 1) {
  let pile = drawPile;
  let discard = discardPile;
  const drawn = [];

  for (let i = 0; i < count; i++) {
    ({ drawPile: pile, discardPile: discard } = refillDrawPile(pile, discard));
    if (pile.length === 0) break;

    drawn.push(pile[pile.length - 1]);
    pile = pile.slice(0, -1);
  }

  return { drawn, drawPile: pile, discardPile: discard };
}
