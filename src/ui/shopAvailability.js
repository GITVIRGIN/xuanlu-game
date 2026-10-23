import {cards, shopItems} from '../core/data.js';
import {MIN_DECK_SIZE} from '../core/types.js';
import {usesC9P3Rules} from '../core/difficulties.js';

// Presentation mirrors the existing shop rejection rules without changing settlement.
export function shopAvailability(state, stock) {
  const run = state.run, item = shopItems[stock?.id];
  const no = (label, reason = label) => ({canBuy:false, label, reason});
  if (!run || !item || state.phase !== 'shop') return no('不可购买');
  if (stock.sold) return no('已售出');
  if(usesC9P3Rules(run)&&(item.once&&run[`bought_${item.id}`]||item.id==='spiritJade'&&run.bought_greatSpiritJade))return no('已完成升级');
  if (run.pendingPurge) return no('请先完成剔牌');
  if (run.gold < stock.price) return no('金钱不足');
  const purge = item.effects?.find(effect => effect.type === 'purgeCard');
  if (purge) {
    if (run.deck.length <= MIN_DECK_SIZE) return no('已达最低牌数', `牌组至少保留 ${MIN_DECK_SIZE} 张，当前无法继续剔牌。`);
    const basic = new Set(['strike','guard','yellowCharm','meditate']);
    const eligible = run.deck.filter(card => {
      const definition = cards[card.cardId];
      return definition && !definition.undeletable && !definition.isCurse && (purge.filter !== 'basic' || basic.has(card.cardId));
    });
    if (eligible.length < (purge.filter === 'twoWithCurse' ? 2 : 1)) return no('无可剔牌', purge.filter === 'basic' ? '牌组中已没有可剔除的基础牌。' : '牌组中没有足够的可剔除卡牌。');
  }
  return {canBuy:true,label:'购买',reason:''};
}
