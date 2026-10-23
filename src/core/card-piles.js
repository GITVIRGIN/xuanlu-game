import { usesC6CardCycle } from "./difficulties.js";
import { recordHandArrival } from "./hand-events.js";
import { shuffle } from "./rng.js";

// Card movement is independent from effect execution and combat orchestration.
export function drawCards(state, count, {allowReshuffle=true}={}) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat) return 0;

  let drawn = 0;
  const handLimit = run.handLimit ?? 5;

  for (let index = 0; index < count; index += 1) {
    if (combat.hand.length >= handLimit) break;

    if (combat.drawPile.length === 0) {
      if (!allowReshuffle) break;
      if (combat.discardPile.length === 0) break;
      if (usesC6CardCycle(run)) {
        if ((combat.flags.reshufflesThisTurn ?? 0) >= 1) {
          combat.log.push("本回合洗牌次数已用完，剩余抽牌停止；下回合恢复。");
          break;
        }
        combat.flags.reshufflesThisTurn = 1;
      }
      combat.drawPile = shuffle(run, combat.discardPile);
      combat.discardPile = [];
      combat.log.push("弃牌堆洗回牌库。");
    }

    const card = combat.drawPile.pop();
    if (card) {
      combat.hand.push(card);
      recordHandArrival(state, card.uid);
      drawn += 1;
    }
  }

  return drawn;
}

