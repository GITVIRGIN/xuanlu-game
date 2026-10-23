import { cards } from './data.js';

export const FULL_DECK_REWARD_GOLD = 15;

// Shared, read-only preview for the reward screen and reward settlement.
// Heavenly definitions are choices that grant a different playable card.
export function cardRewardOutcome(run, rewardCard) {
  const cardId = rewardCard?.heavenlyTrigger ? rewardCard.triggerTripleCardId : rewardCard?.id;
  const card = cards[cardId];
  const full = (run?.deck?.length ?? 0) >= (run?.deckLimit ?? 30);
  return { cardId, card, full, gold: full ? FULL_DECK_REWARD_GOLD : 0 };
}
