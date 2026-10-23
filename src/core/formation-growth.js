import { cards } from './data.js';
import { deckStyleScores, fusionRouteProgress } from './archetypes.js';

const stages = ['commit', 'formed', 'highrollA', 'mastery', 'highrollB', 'base'];

// One next step per route, from public owned cards only. No test target, outcome,
// hidden future draw or win-rate target is an input to the reward rules.
export function nextFormationSteps(run, eligibleCards) {
  const progress = fusionRouteProgress(run, cards), scores = deckStyleScores(run, cards);
  const groups = new Map();
  for (const card of eligibleCards) {
    const list = groups.get(card.fusionRoute) ?? [];
    list.push(card); groups.set(card.fusionRoute, list);
  }
  return [...groups].map(([key, list]) => {
    const route = progress[key];
    const missing = list.filter(card => !route?.stageCounts[card.fusionStage]);
    missing.sort((a, b) => stages.indexOf(a.fusionStage) - stages.indexOf(b.fusionStage));
    const card = missing[0];
    const score = (route?.routeCardCount ?? 0) * 100 + key.split('+').reduce((n, id) => n + (scores[id] ?? 0), 0);
    return { card, score };
  }).filter(x => x.card).sort((a, b) => b.score - a.score || a.card.id.localeCompare(b.card.id)).slice(0, 2).map(x => x.card);
}

export function addFormationChoices(run, rewards, routeCards, triggers) {
  const offered = new Set(rewards.filter(x => x.type === 'card').map(x => x.value));
  const due = run.floor >= 4 && (run.floor % 2 === 0 || run.currentNode?.rewardKind === 'bossPremium');
  const choices = triggers.length ? triggers : due ? nextFormationSteps(run, routeCards) : [];
  for (const card of choices) {
    if (offered.has(card.id)) continue;
    rewards.push({ id: `reward_growth_${run.floor}_${card.id}`, type: 'card', value: card.id,
      growthHint: card.heavenlyTrigger
        ? '天尊将临，群魔已嗅到危险。承接契机后，若山路将尽，还须破开围堵，再战虚渊主宰。'
        : '悟道进阶：沿已修路线迈向下一重境界；与本次其他机缘择一。' });
  }
  return rewards;
}
