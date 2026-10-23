import { heavenlySiegeText } from '../core/heavenly-siege.js';
import { createHandMotion } from "../ui/handMotion.js";
import { relicTextForRun } from "../ui/relicText.js";
import { spellSpecializationCount } from "../core/relic-triggers.js";
import { previewCombatEntry, createEntryPreviewPanel } from "../ui/entryPreview.js";
import { canExchangeCard, canRetainCard, exchangeableUnretained } from "../core/hand-rhythm.js";
import { createImpactFeedback } from "../ui/impactFeedback.js";
import { cardDefinitionForRun } from "../core/card-definition.js";
import { createPersistentGameStore, getReplayPersistenceNotice } from "./replayStorage.js";
import { describeStatus, statusPresentation } from "../ui/statusPresentation.js";
import { createStatusOverview, createStatusDialog, createFormationDialog } from "../ui/statusView.js";
import { previewRelicVitals } from "../ui/relicRewardPreview.js";
import { shopAvailability } from "../ui/shopAvailability.js";
import { shopItemForRun } from "../core/shop.js";
import { attachHandViewport } from "../ui/handView.js";
import { attachCardDetailGesture } from "../ui/cardGestures.js";
import { createCardArtwork } from "../ui/cardArtView.js";
import { createSymbol } from "../ui/symbols.js";
import { createEmptyHand } from "../ui/emptyStateView.js";
import { validateAction } from "../core/game-commands.js";
import { cards, gradeInfo, rarityInfo, relics, shopItems, statusInfo, styleInfo } from "../core/data.js";
import { archetypeRanking, dominantArchetype, styleLabel } from "../core/archetypes.js";
import { cardRewardOutcome } from "../core/reward-outcome.js";
import { previewEnemyIntent, effectiveMaxEnergy, trueMartialFormationInfo, bossBlockCadenceApplies } from "../core/combat.js";
import { canShowTrueMartialEntry, isTrueMartialUnlocked } from "../core/state.js";
import { clearSave, loadGame, migrateGameState, saveGame, getSaveRecovery, getRecoveryRaw, resolveSaveRecovery, getPersistenceNotice } from "../core/save.js";
import { renderSaveRecovery } from "../ui/recoveryView.js";
import { decodeSave, encodeSave } from "../core/save-codec.js";
import { readLocalBackupFile } from "./localBackup.js";
import { locksExchangeReplacements, usesC8Rules, usesC8P2Rules, usesC8P3Rules, usesC8P5Rules, usesC8P6Rules, usesC8P7Rules, usesC8P8Rules, usesC8P9Rules, usesC8P10Rules, usesC8P12Rules, ordinaryBossPressureInfo, usesC7Rhythm, usesC6CardCycle, usesC6Regular, DIFFICULTIES, difficultyLabel, difficultyForRun, blockDecayExplanation, blockDecayForRun, isRebalancedRules, tuningForRun, controlBreakEnabled } from "../core/difficulties.js";
import {C8P3_SHELL_GUARD,C8P3_SHELL_GUARD_SPEND,tribulationThresholdForRun,tribulationDamageForRun} from '../core/rules.js';
import { MAX_FLOOR, TRUE_MARTIAL_MAX_FLOOR, DIFFICULTY_BEGINNER, MIN_DECK_SIZE, UNDELETABLE_CARD_IDS } from "../core/types.js";
import { gameVersion } from "../core/version.js";
import { createRunGoal, goalProgress } from "../core/goals.js";
import { talentCost, talentDefinitions, talentLevel } from "../core/progression.js";
import { MYTH_FACTIONS, MYTH_MASTERY_MAX, MYTH_MASTERY_PERKS, cardMythBoost, effectiveCardCost, hasMythMasteryPerk } from "../core/myth.js";
import { clearCloudConfig, connectCloud, downloadCloudSave, loadCloudConfig, saveCloudConfig, uploadCloudSave } from "../core/cloud.js";
import { assetUrl } from "../ui/assetPath.js";
import { R5_MAP_STAGE_BACKGROUNDS, mapStageBackgroundForFloor, enemyBattleArt } from "../ui/uiR5Assets.js";

const app = document.querySelector("#app");
const game = createPersistentGameStore();
let state = game.getState(); // Read-only view of the store; never assigned elsewhere.
game.subscribe(snapshot => { state = snapshot; });
const handMotion=createHandMotion();
let pendingHandEvents=[];
let pendingBloodRite=null;
let selectedTargetUid = null;
let detailInfo = null;
let pileInfo = null;
let progressionOpen = false;
let cloudOpen = false;
let cloudBusy = false;
let cloudMessage = "";
let cloudTimer = null;
let localBackupCandidate = null;
let localBackupMessage = "";
let suppressCardClickUntil = 0;
const cardGestureCleanups = new Set();
let releaseHandView = () => {};
let impactTransition = false;
let animationRate = 1;
const impactFeedback = createImpactFeedback({ onSettled: () => {
  if (!impactTransition) return;
  impactTransition = false; app.inert = false; delete app.dataset.impactTransition;
  document.querySelector('.impact-settling-note')?.remove(); render();
}});

function uiIcon(fileName, alt, className = "uiimg-icon") {
  const names = {"ui-gold.svg":"gold","ui-relic.svg":"relic","ui-reward.svg":"scroll","ui-scroll-hint.svg":"scroll","ui-heart.svg":"heart","intent-attack.svg":"attack","intent-block.svg":"block"};
  return createSymbol(names[fileName], className);
}

function statusIcon(statusId, className = "uiimg-status-icon") {
  return createSymbol(statusId, className);
}

function cardFrameRarity(rarity) {
  if (rarity === "legendary") return "legendary";
  if (rarity === "epic") return "rare";
  if (rarity === "rare") return "uncommon";
  return "common";
}

function dispatch(action) {
  if (impactTransition) return;
  const previousPhase = state.phase;
  const previousCombat = state.run?.combat;
  // V2.5: reset UI state on new game start
  const newGameActions = new Set(["startRun", "startRegular", "startHard", "startTrueMartial"]);
  if (newGameActions.has(action.type)) {
    impactFeedback.clear("new-run");
    selectedTargetUid = null;
    detailInfo = null;
    pileInfo = null;
    progressionOpen = false;
  }
  const result = game.dispatch(action);
  pendingHandEvents=result.events.filter(e=>e.type==="handCardAdded");
  pileInfo = null;
  if (result.accepted && detailInfo?.type === "combatStatuses") detailInfo = null;

  const alive = state.run?.combat?.enemies.filter((enemy) => enemy.hp > 0) ?? [];
  if (!alive.some((enemy) => enemy.uid === selectedTargetUid)) {
    selectedTargetUid = alive[0]?.uid ?? null;
  }

  scheduleCloudSync();
  const impacts = result.events.filter(event => event.type.startsWith("enemy"));
  if (result.accepted && impacts.length && previousPhase === "combat" && state.phase !== "combat") {
    // Rules and persistence have already committed. Hold only the old enemy DOM
    // briefly so the final hit has a truthful target before showing its result.
    impactTransition = true; app.inert = true; app.dataset.impactTransition = "true";
    for (const hit of impacts.filter(e => e.type === "enemyImpact")) {
      const enemy = [...app.querySelectorAll('.enemy')].find(n => n.dataset.enemyUid === hit.targetUid);
      const maxHp = previousCombat?.enemies.find(e => e.uid === hit.targetUid)?.maxHp;
      if (!enemy || !maxHp) continue;
      enemy.querySelector('.hp-meter em').textContent = `${hit.hpAfter}/${maxHp}`;
      enemy.querySelector('.hp-meter .meter-fill').style.width = `${hit.hpAfter / maxHp * 100}%`;
      enemy.querySelector('.block-meter em').textContent = `格挡 ${hit.blockAfter}`;
      enemy.classList.toggle('defeated', hit.hpAfter <= 0);
    }
    const note = el("div", "impact-settling-note", "命中结算中…"); document.body.append(note);
    impactFeedback.play(impacts, state, { holdResult: true });
    return;
  }
  render();
  if (result.accepted && impacts.length) impactFeedback.play(impacts, state);
}

function render() {
  if (impactTransition) return;
  releaseHandView(); releaseHandView = () => {};
  handMotion.capture(document.querySelector(".hand"));
  for (const dispose of cardGestureCleanups) dispose();
  cardGestureCleanups.clear();
  impactFeedback.reconcile(state);
  const previousHandScroll = document.querySelector('.hand')?.scrollLeft ?? 0;
  const previousPhase = app.dataset.phase;
  const previousPageScroll = window.scrollY;
  const disclosures = [...app.querySelectorAll('[data-ui-disclosure]')].map(n => [n.dataset.uiDisclosure, n.open]);
  const scrollAreas = [...app.querySelectorAll('[data-ui-scroll]')].map(n => [n.dataset.uiScroll, n.scrollTop]);
  const recovery = getSaveRecovery();
  if (recovery) {
    const restore = choice => {
      try { game.replaceState(resolveSaveRecovery(choice), { source: "saveRecovery" }); } catch {}
      render();
    };
    app.replaceChildren(renderSaveRecovery(recovery, {
      onPrevious: () => restore("previous"),
      onHome: () => restore("home"),
      onDownload: () => {
        const url = URL.createObjectURL(new Blob([getRecoveryRaw()], { type: "application/json" }));
        const link = document.createElement("a"); link.href = url; link.download = "xuanlu-original-save.json"; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
    }));
    return;
  }
  app.replaceChildren(renderShell());
  app.dataset.phase = state.phase;
  document.title=state.run?`玄箓行 · ${difficultyForRun(state.run).shortLabel} · 第${state.run.floor}层`:'玄箓行';
  if (previousPhase === state.phase) {
    for (const [key, open] of disclosures) {
      const node = [...app.querySelectorAll('[data-ui-disclosure]')].find(n => n.dataset.uiDisclosure === key);
      if (node) node.open = open;
    }
    for (const [key, top] of scrollAreas) {
      const node = [...app.querySelectorAll('[data-ui-scroll]')].find(n => n.dataset.uiScroll === key);
      if (node) node.scrollTop = top;
    }
  }
  const mobileStatusOpen = ["combatStatuses", "tmFormation", "combatRules"].includes(detailInfo?.type) && window.innerWidth <= 700;
  document.body.classList.toggle("combat-status-modal-open", mobileStatusOpen);
  if (mobileStatusOpen) for (const child of app.querySelector(".shell").children) {
    if (!child.classList.contains("combat-status-layer")) child.inert = true;
  }
  const persistenceNotice = getPersistenceNotice() || getReplayPersistenceNotice();
  if (persistenceNotice) {
    const notice = el("p", "save-notice", persistenceNotice); notice.setAttribute("role", "alert"); app.prepend(notice);
  }
  const hand = document.querySelector(".hand");
  const hint = document.querySelector(".hand-swipe-hint");
  if (hand && hint) {
    hand.scrollLeft = handMotion.hasArrivals ? 0 : previousHandScroll;
    releaseHandView = attachHandViewport(hand, hint);
  }
  window.scrollTo({ top: previousPhase === state.phase ? previousPageScroll : 0, behavior: 'instant' });
  handMotion.finish(hand,animationRate); pendingHandEvents=[];
  if(pendingBloodRite){
    const layer=renderBloodRitePrompt();document.querySelector('.shell').append(layer);
    for(const child of document.querySelector('.shell').children)if(child!==layer)child.inert=true;
  }
}

function renderShell() {
  const shell = el("section", "shell");
  shell.dataset.phase = state.phase;
  shell.append(renderHeader());
  if(state.run?.trueMartial&&['route','reward','shop'].includes(state.phase))shell.append(createEntryPreviewPanel(previewCombatEntry(state)));
  const special=state.run?.goal?.special;
  if(special?.active&&!state.run.finished&&!['home','martialSelect'].includes(state.phase)){
    const banner=el('section','special-goal-banner',[el('strong','',`玄箓异兆 · 残片 ${special.fragments??0}/${special.requiredFragments??2}`),el('span','','集齐后立即完成特殊通关')]);
    banner.dataset.specialFragments=String(special.fragments??0);banner.dataset.specialRequired=String(special.requiredFragments??2);shell.append(banner);
  }

  if (state.phase === "home") {
    shell.append(renderHome());
  }

  if (state.phase === "route") {
    shell.append(renderRoute());
  }

  if (state.phase === "combat") {
    shell.append(renderCombat());
  }

  if (state.phase === "reward") {
    shell.append(renderReward());
  }

  if (state.phase === "shop") {
    shell.append(renderShop());
  }

  if (state.phase === "martialSelect") {
    shell.append(renderMartialSelect());
  }

  if (state.phase === "gameOver") {
    shell.append(renderGameOver());
    if (game.getReplay().entries.length > 0) {
      shell.append(downloadReplayButton());
    };
  }

  if (detailInfo) {
    shell.append(renderDetailPanel(detailInfo));
  }

  if (pileInfo) {
    shell.append(renderPilePanel(pileInfo));
  }

  if (progressionOpen && !["home", "gameOver"].includes(state.phase)) {
    shell.append(renderProgressionOverlay());
  }

  if (cloudOpen) {
    shell.append(renderCloudOverlay());
  }

  if (state.phase === "combat" && state.run?.pendingChoice?.type === "discardPick") {
    shell.append(renderDiscardPickPanel(state.run));
  }

  // V2.5: don't show purge overlay on gameOver
  if (state.phase !== "gameOver" && state.run?.pendingPurge) {
    // A mandatory card choice owns input until it is resolved. In particular,
    // do not expose the covered save/shop controls to keyboard or assistive input.
    for (const background of shell.children) background.inert = true;
    const choice = renderPurgeOverlay(state.run);
    choice.setAttribute("role", "dialog");
    choice.setAttribute("aria-modal", "true");
    choice.setAttribute("aria-label", "剔牌选择");
    shell.append(choice);
  }

  return shell;
}

function renderHeader() {
  const inGame = state.phase !== "home" && state.phase !== "gameOver";
  const header = el("header", "topbar");
  header.append(
    el("div", "brand", [
      image("./assets/seal.svg", "玄箓印"),
      el("div", "", [el("h1", "", "玄箓行"), el("p", "", "独立重构版")]),
    ]),
    el("div", "topbar-actions", [
      el("div", "meta", [
        stat("残魂", state.meta.soul),
        stat("行旅", state.meta.totalRuns),
        stat("通关", state.meta.wins),
      ]),
      inGame && state.phase !== "reward" ? "" : button(state.phase === "reward" ? "存档" : "云存档", "ghost small cloud-shortcut", () => {
        cloudOpen = true;
        render();
      }),
      animationSpeedButton(),
      state.phase === "combat" ? renderMobileRunTools(state.run) : null,
    ]),
  );
  return header;
}
function animationSpeedButton(mobile=false){
 const control=button(animationRate===1?'动画：完整':'动画：3倍速',mobile?'mobile-run-tool-button':'ghost small animation-speed-control',()=>{animationRate=animationRate===1?3:1;impactFeedback.setPlaybackRate(animationRate);render();});
 control.title='只调整动画播放速度，伤害、能量、抽牌和其他规则照常结算。';control.setAttribute('aria-pressed',String(animationRate===3));return control;
}

function renderDifficultyButtons() {
  return DIFFICULTIES.map(d => {
    if (d.requiresUnlock) return renderMartialEntry();
    const entry=button(d.label,d.id==='beginner'?'primary':'ghost',()=>dispatch({type:d.startAction}));
    entry.title=d.description;
    return entry;
  });
}

function renderMartialEntry() {
  const entry=button("真武模式", "danger", () => dispatch({type:"martialSelect"}));
  entry.disabled=!canShowTrueMartialEntry(state);
  if(entry.disabled) {entry.textContent="真武 · 待解锁";entry.title="集齐普通遗物，并使三个箓印达到三级后解锁。";}
  return entry;
}

function renderHome() {
  const view = el("section", "home");
  view.style.setProperty('--scene-art', `url("${assetUrl(R5_MAP_STAGE_BACKGROUNDS.stageGate.url)}")`);
  view.append(
    el("div", "home-stack", [
      el("div", "intro", [
        el("span", "intro-eyebrow", "山行 · 构筑 · 轮回"),
        el("h2", "", "携残箓入山"),
        el("p", "", "循山路斩妖，以战意、雷法与异术构筑你的牌组。收集遗物，修习箓印，行至黑山尽头。"),
        el("div", "difficulty-choices", [
          ...renderDifficultyButtons(),
        ].filter(Boolean)),
        canShowTrueMartialEntry(state) ? null : el("p", "difficulty-unlock-note", "真武解锁：集齐普通遗物，并使三个箓印达到三级。"),
        el("div", "release-link", [
          (() => { const a = document.createElement("a"); a.href = "RELEASE_NOTES.md"; a.target = "_self"; a.textContent = "发布说明与新手指南"; return a; })(),
        ]),
      ]),
      renderCodex(),
      renderProgression(),
    ]),
  );
  return view;
}



function renderMartialSelect() {
  const styles = [
    { id: "physical", name: "物理", desc: "杀意叠伤 · 斩杀", relic: "破军令", art: "warGodStrike" },
    { id: "spell", name: "法术", desc: "雷印天劫 · 爆发", relic: "九天雷劫", art: "thunderCharm" },
    { id: "bleed", name: "流血", desc: "血魔自残 · 吸血", relic: "修罗心", art: "bloodSurge" },
    { id: "poison", name: "中毒", desc: "毒瘴虚弱 · 消耗", relic: "万毒真经", art: "centipedeJar" },
    { id: "control", name: "控制", desc: "离间禁锢 · 施控护身", relic: "混沌灵宝", art: "discordCharm" },
    { id: "shell", name: "龟壳", desc: "叠甲反震 · 铁壁", relic: "玄龟甲", art: "thornMail" },
  ];
  const view = el("section", "martial-select");
  view.style.setProperty('--scene-art', `url("${assetUrl(R5_MAP_STAGE_BACKGROUNDS.skyPlatform.url)}")`);
  view.append(
    el("h2", "", "真武问道"),
    el("p", "muted", "选择起始流派，携专属牌组与遗物，迎战二十五层试炼。"),
    el("div", "martial-grid", styles.map(s => {
      const btn = el("button", "martial-card", [
        createCardArtwork(s.art, `${s.name}流派代表画`, { className: "home-style-art", lazy: false }),
        el("div", "martial-card-copy", [el("strong", "", s.name), el("span", "", s.desc), el("em", "", `起始遗物 · ${s.relic}`)]),
      ]);
      btn.dataset.styleId = s.id;
      btn.addEventListener("click", () => dispatch({ type: "startTrueMartial", style: s.id }));
      return btn;
    })),
    button("返回", "ghost", () => dispatch({ type: "cancelMartial" })),
  );
  return view;
}

// V3.0: True Martial formation panel
function renderTrueMartialFormationPanel(run) {
  const info = trueMartialFormationInfo(run);
  if (!info) return el("div");
  const panel = el("div", "tm-formation-panel");
  const chip = el("span", "tm-formation-chip", info.name);
  panel.append(
    el("div", "tm-formation-title", [chip, ` 阵势 ${info.pressure} | ${info.stageLabel}`]),
    el("span", "tm-formation-summary", info.summary),
    button("详情", "ghost-tiny", () => {
      detailInfo = { type: "tmFormation", formation: info };
      render();
    }),
  );
  return panel;
}

function renderBattleStageCaption(stage, run, combat) {
  const formation = trueMartialFormationInfo(run);
  const pressure=ordinaryBossPressureInfo(run);
  return el("div", "battle-stage-caption", [
    el("strong", "", stage.displayName), el("span", "", `第 ${combat.turn} 回合`),
    formation ? button(`${formation.name} · 阵势 ${formation.pressure} · 详情`, "mobile-formation-button", () => {
      detailInfo = { type: "tmFormation", formation }; render();
    }) : null,
    usesC8Rules(run)&&formation?.stage==='final'?el('span','combat-escalation-warning',formation.nextTrigger):null,
    usesC8Rules(run)&&tuningForRun(run).cleanseInterval?el('span','combat-escalation-warning',combat.turn%tuningForRun(run).cleanseInterval===0?'本回合结束净化：敌方先结算毒伤，再将流血、毒瘴减半':`敌方净化每${tuningForRun(run).cleanseInterval}回合一次：流血、毒瘴减半（${tuningForRun(run).cleanseInterval-combat.turn%tuningForRun(run).cleanseInterval}回合后）`):null,
    usesC8Rules(run)&&!run.trueMartial&&spellSpecializationCount(run)>0?el('span','spell-guard-progress',`雷法护身：法术牌 ${spellSpecializationCount(run)}/4 · 达标后每回合首次天劫获得6格挡`):null,
    pressure?el('span','combat-escalation-warning',pressure.current?`首领压迫 +${pressure.current}：每次攻击额外承伤，之后每回合 +${pressure.step}（伤害预告已计入）`:`第${pressure.startTurn}回合起首领压迫：攻击承伤每回合 +${pressure.step}（还剩${pressure.turnsUntil}回合）`):null,
  ].filter(Boolean));
}

function renderCombat() {
  const run = state.run;
  const combat = run.combat;
  const view = el("section", "combat-layout");
  const stageBackground = mapStageBackgroundForFloor(run.floor);
  const runPanel = renderRunPanel(run);
  runPanel.append(renderTrueMartialFormationPanel(run));

  if (!selectedTargetUid) {
    selectedTargetUid = combat.enemies.find((enemy) => enemy.hp > 0)?.uid ?? null;
  }

  view.append(
    runPanel,
    renderMobileRunSummary(run),  // HF5: mobile-only horizontal player summary
    el("section", "battlefield r3-combat-bg", [
      renderBattleStageCaption(stageBackground, run, combat),
      renderActionBanner(combat.log),
      el("div", "enemy-row", combat.enemies.length ? combat.enemies.map(renderEnemy) : [el("p", "empty-content-note", "敌方已退场。结束回合可完成当前战斗结算。")]),
      renderHand(run, combat),
    ]),
    renderLog(combat.log),
  );

  const battlefield = view.querySelector(".battlefield");
  if (battlefield) {
    battlefield.dataset.mapStageKey = stageBackground.key;
    battlefield.dataset.mapStageLabel = stageBackground.label;
    battlefield.dataset.mapStageBackground = stageBackground.url;
    battlefield.style.setProperty("--r5-map-stage-bg", `url("${assetUrl(stageBackground.url)}")`);
  }

  const jumpTo = (selector) => view.querySelector(selector)?.scrollIntoView({
    block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
  const mobileNavigation = el("nav", "mobile-battle-jump", [
    button("敌阵 ↑", "ghost", () => jumpTo(".enemy-row")),
    button("手牌 ↓", "ghost", () => jumpTo(".hand-area")),
  ]);
  mobileNavigation.setAttribute("aria-label", "战斗区域快捷跳转");
  view.append(mobileNavigation);

  return view;
}

function renderRoute() {
  const run = state.run;
  const view = el("section", "route-layout");
  const stage = mapStageBackgroundForFloor(run.floor);
  view.style.setProperty('--scene-art', `url("${assetUrl(stage.url)}")`);
  view.append(
    renderRunPanel(run),
    el("section", "route-view", [
      el("span", "scene-eyebrow", stage.displayName),
      el("h2", "", "选择下一步"),
      el("p", "", heavenlySiegeText(run) || "主线推进通关进度；支线不推进主线层数，奖励更偏资源。"),
      el("div", "route-grid", (run.nodeChoices ?? []).map(renderRouteNode)),
    ]),
  );
  return view;
}

function renderRouteNode(node) {
  const card = el("article", `route-node route-${node.type}`);
  const actionClass = ["main", "siege"].includes(node.type) ? "primary" : "ghost";
  card.append(
    el("span", "card-rarity", routeTypeLabel(node.type)),
    el("h3", "", node.title),
    el("p", "", node.text),
    el("strong", "route-reward", node.rewardText),
    button(node.type === "shop" ? "逛商店" : "进入", actionClass, () => dispatch({ type: "chooseNode", nodeId: node.id })),
  );
  return card;
}

function routeTypeLabel(type) {
  if (type === "main") return "主线";
  if (type === "side") return "支线";
  if (type === "siege") return "群魔围堵";
  return "商店";
}

function renderShop() {
  const run = state.run;
  const view = el("section", "route-layout");
  view.style.setProperty('--scene-art', `url("${assetUrl(R5_MAP_STAGE_BACKGROUNDS.mountainRoad.url)}")`);
  view.append(
    renderRunPanel(run),
    el("section", "shop-view", [
      el("div", "shop-head", [
        el("div", "", [el("h2", "", "山路商店"), el("p", "", "金币来自关卡掉落，只购买本局内的成长。")]),
        stat("金", run.gold),
      ]),
      el("div", "reward-run-summary shop-run-summary", [
        el("span", "shop-hp", `生命 ${run.hp}/${run.maxHp}`),
        el("span", "shop-gold", `金币 ${run.gold ?? 0}`),
        el("span", "shop-deck", `牌组 ${run.deck.length}/${run.deckLimit ?? 30}`),
        el("span", "shop-energy-cap", `能量上限 ${effectiveMaxEnergy(run)}`),
      ]),
      el("p", "shop-result", state.message),
      el("div", "shop-grid", run.shopStock?.length ? run.shopStock.map(renderShopItem) : [el("p", "empty-content-note", "店中暂无商品，可以离开商店继续行旅。")]),
      button("离开商店", "primary", () => dispatch({ type: "leaveShop" })),
    ]),
  );
  return view;
}

function renderShopItem(stockItem) {
  const item = shopItemForRun(state.run,stockItem.id);
  const availability = shopAvailability(state, stockItem);
  const { canBuy } = availability;
  const resultText = stockItem.sold && item.effects?.some(effect => effect.type === "purgeCard") && !state.run.pendingPurge
    ? "剔牌已完成。" : stockItem.resultText;
  const node = el("article", `shop-item ${stockItem.sold ? "sold" : ""}`);
  node.append(
    el("strong", "", item.name),
    el("p", "", item.text),
    resultText ? el("p", "shop-result", resultText) : "",
    el("span", "shop-price", stockItem.sold ? "已售出" : `${stockItem.price} 金`),
    button(availability.label, canBuy ? "primary" : "ghost", () => {
      if (canBuy) dispatch({ type: "buyShopItem", itemId: stockItem.id });
    }),
  );
  node.querySelector("button").disabled = !canBuy;
  if (availability.reason) node.querySelector("button").title = availability.reason;
  if (!canBuy && !stockItem.sold && availability.label !== "金钱不足") node.append(el("p", "shop-result", availability.reason));
  return node;
}

function renderReward() {
  const run = state.run;
  const view = el("section", "reward-view r3-reward-bg");
  const rollRemaining = (run.rollsMax ?? 3) - (run.rollsUsed ?? 0);
  view.append(
    el("h2", "reward-title", [uiIcon("ui-reward.svg", "reward", "uiimg-title-icon"), el("span", "", state.message)]),
    el("div", "reward-run-summary", [
      el("span", "reward-hp", `生命 ${run.hp}/${run.maxHp}`),
      el("span", "reward-gold", `金币 ${run.gold ?? 0}`),
      el("span", "reward-deck", `牌组 ${run.deck.length}/${run.deckLimit ?? 30}`),
      el("span", "reward-energy-cap", `能量上限 ${effectiveMaxEnergy(run)}`),
    ]),
    el("p", "", `第 ${run.floor} 层已清净，选择一份机缘继续前行。`),
    el("strong", "gold-drop", [uiIcon("ui-gold.svg", "gold", "uiimg-inline-icon"), el("span", "", `本关掉落 ${run.lastGoldDrop ?? 0} 金`)]),
  );

  const rewards = el("div", "reward-grid");
  for (const reward of run.rewards) {
    rewards.append(renderRewardChoice(reward));
  }
  if (!run.rewards.length) rewards.append(el("p", "empty-content-note", "本次没有可选机缘。可以跳过拿牌继续前行，或使用剩余刷新次数。"));

  view.append(rewards);
  const canRefreshCards=run.rewards.some(reward=>reward.type==='card');
  const refresh=button(rollRemaining<=0?'刷新已用完':canRefreshCards?`刷新卡牌 (${rollRemaining} 次)`:'当前无卡牌可刷新','ghost',()=>dispatch({type:'rollRewards'}));
  refresh.disabled=rollRemaining<=0||!canRefreshCards;
  view.append(el('p','muted reward-refresh-note','刷新只替换卡牌奖励，金币、疗伤和遗物不会改变。'));
  view.append(el("div", "reward-actions", [
    button("跳过拿牌", "ghost", () => dispatch({ type: "skipReward" })),
    refresh,
  ].filter(Boolean)));
  return view;
}


function downloadReplayButton() {
  const btn = el("button", "ghost replay-download", "下载回放");
  btn.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ ...game.getReplay(), result: { floor: state.run?.floor, won: !!state.run?.goal?.completedBy } }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "replay_" + Date.now() + ".json"; a.click();
    URL.revokeObjectURL(url);
  });
  return btn;
}

function renderGameOver() {
  const view = el("section", "game-over-layout");
  view.style.setProperty('--scene-art', `url("${assetUrl(R5_MAP_STAGE_BACKGROUNDS.spiritSpring.url)}")`);
  const won = Boolean(state.run?.goal?.completedBy);
  // Acquisition affinity affects reward offers and can outlive removed cards.
  // The ending describes the current deck; shared fusion styles split its weight.
  const baseCards=new Set(['strike','guard','yellowCharm','meditate']),deckScores={};
  for(const inst of state.run?.deck??[]){
    const card=cards[inst.cardId];
    if(!card||baseCards.has(inst.cardId))continue;
    const styles=[...new Set(card.fusionStyles?.length?card.fusionStyles:[card.style])].filter(id=>styleInfo[id]);
    for(const id of styles)deckScores[id]=(deckScores[id]??0)+(2+(card.grade??1))/styles.length;
  }
  const ranked=Object.entries(deckScores).sort((a,b)=>b[1]-a[1]);
  const builtLabel=ranked.filter(([,score])=>Math.abs(score-(ranked[0]?.[1]??0))<1e-9).map(([id])=>styleLabel(id)).join(' / ');
  const builtText=`当前牌组：${builtLabel||'尚未成型'}`;
  view.append(el("section", "game-over", [
    el("span", "scene-eyebrow", won ? "此行功成" : "残魂归来"),
    el("h2", "", won ? (state.run?.trueMartial ? "真武问道 · 圆满" : "山路尽头，箓印长明") : "此行暂歇，再续前路"),
    ...(state.run?[el('div','ending-run-context',[
      el('strong','ending-difficulty',`本局：${difficultyLabel(state.run)}`),
      el('span','ending-build',state.run.trueMartial?`${styleLabel(state.run.trueMartialStyle)}起手 · ${builtText}`:builtText),
    ])]:[]),
    el("p", "ending-message", state.message === "毒火入骨，行旅止步。" ? "持续伤害耗尽了生命，行旅止步。" : state.message),
    state.run ? renderRunSummary(state.run) : el("p", "", "旧梦已散。"),
    el("div", "actions", [
      ...renderDifficultyButtons(),
      button("清除存档", "ghost", () => {
        clearSave();
        dispatch({ type: "reset" });
        render();
      }),
    ].filter(Boolean)),
  ]));
  view.append(renderProgression());
  return view;
}

function renderProgressionEntry() {
  return el("section", "progression-entry", [
    el("div", "", [el("strong", "", "残魂修行"), el("span", "", `${state.meta.soul} 残魂`)]),
    button("查看", "ghost small", () => {
      progressionOpen = true;
      render();
    }),
  ]);
}

function renderProgressionOverlay() {
  return el("aside", "progression-overlay", [
    el("div", "detail-head", [
      el("div", "", [el("span", "muted", "局外成长"), el("h2", "", "残魂修行")]),
      button("关闭", "ghost small", () => {
        progressionOpen = false;
        render();
      }),
    ]),
    renderProgression({ readonly: true }),
  ]);
}

function renderProgression({ readonly = false } = {}) {
  const talents = Object.values(talentDefinitions);
  return el("section", "progression-panel", [
    el("div", "progression-head", [
      el("div", "", [
        el("h2", "", "残魂修行"),
        el("p", "muted", readonly ? "这些修行已在本局开局时生效。" : "局外成长只影响下一局开局。"),
      ]),
      stat("残魂", state.meta.soul),
    ]),
    el("div", "talent-grid", talents.map((definition) => renderTalent(definition, readonly))),
    renderMythMastery(),
  ]);
}

function renderTalent(definition, readonly = false) {
  const level = talentLevel(state.meta, definition.id);
  const cost = talentCost(definition, level);
  const maxed = cost === null;
  const canBuy = !maxed && state.meta.soul >= cost;
  const node = el("article", `talent ${maxed ? "maxed" : ""}`);
  const children = [
    el("div", "talent-title", [el("strong", "", definition.name), el("span", "", `${level}/${definition.maxLevel}`)]),
    el("p", "", definition.text),
    readonly ? el("span", "talent-cost", level > 0 ? "本局已生效" : "未点亮") : el("span", "talent-cost", maxed ? "已点满" : `消耗 ${cost} 残魂`),
  ];

  if (!readonly) {
    children.push(button(maxed ? "已满" : canBuy ? "点亮" : "残魂不足", canBuy ? "primary small" : "ghost small", () => {
      if (canBuy) dispatch({ type: "buyTalent", talentId: definition.id });
    }));
  }

  node.append(...children);
  if (!readonly) node.querySelector("button").disabled = !canBuy;

  return node;
}

function renderMythMastery() {
  return el("section", "myth-mastery-panel", [
    el("div", "progression-head slim-head", [
      el("div", "", [
        el("h2", "", "派系箓印"),
        el("p", "muted", "深入失败可获得 1 点箓印，通关获得 2 点；优先本局主修派系，溢出会补最低派系。"),
      ]),
    ]),
    el(
      "div",
      "talent-grid myth-grid",
      MYTH_FACTIONS.map((tag) => renderMythMasteryItem(tag)),
    ),
  ]);
}

function renderMythMasteryItem(tag) {
  const level = state.meta.mythMastery?.[tag] ?? 0;
  const statusBonus = Math.floor(level / 2);
  const perk = MYTH_MASTERY_PERKS[tag]?.text ?? "";
  return el("article", `talent myth-talent ${level >= MYTH_MASTERY_MAX ? "maxed" : ""}`, [
    el("div", "talent-title", [el("strong", "", `${tag}箓印`), el("span", "", `${level}/${MYTH_MASTERY_MAX}`)]),
    el("p", "", level > 0 ? `同派系牌：伤害、格挡、治疗 +${level}；状态叠层 +${statusBonus}。${perk}` : `尚未刻入。${perk}`),
    el("span", "talent-cost", level >= MYTH_MASTERY_MAX ? "满级质变已生效" : level > 0 ? "自动生效" : "通关解锁"),
  ]);
}

function renderCloudPanel() {
  const config = loadCloudConfig();
  const statusText = cloudMessage || (config.userLogin ? `已连接 ${config.userLogin} / ${config.playerId || "未设ID"}` : "未连接云存档");
  return el("section", "cloud-panel", [
    el("div", "cloud-head", [
      el("div", "", [el("h2", "", "云存档"), el("p", "muted", statusText)]),
      config.autoSync ? el("span", "cloud-badge", "自动") : el("span", "cloud-badge muted-badge", "手动"),
    ]),
    el("div", "cloud-fields", [
      field("GitHub Token", input("cloud-token", "password", "", config.token ? "已保存 Token，留空沿用" : "只填 Token，不填密码")),
      field("玩家ID", input("cloud-player", "text", config.playerId ?? "", "例如 xuanlu-main")),
      labelWrap("cloud-check", "自动上传", checkbox("cloud-auto", Boolean(config.autoSync))),
    ]),
    el("div", "cloud-actions", [
      button(cloudBusy ? "处理中" : "连接", "ghost small", () => handleCloudAction("connect")),
      button("上传本地", "primary small", () => handleCloudAction("upload")),
      button("读取云端", "ghost small", () => handleCloudAction("download")),
      button("清除连接", "ghost small", () => {
        clearCloudConfig();
        cloudMessage = "已清除云存档连接。";
        render();
      }),
    ]),
    el("p", "cloud-note", "云端使用玩家自己的 GitHub Token 和私有 Gist；不同玩家ID对应不同存档。"),
  ]);
}

function renderCloudOverlay() {
  return el("aside", "cloud-overlay", [
    el("div", "detail-head", [
      el("div", "", [el("span", "muted", "本地与云端"), el("h2", "", "云存档")]),
      button("关闭", "ghost small", () => {
        cloudOpen = false;
        render();
      }),
    ]),
    renderCloudPanel(),
    renderLocalBackupPanel(),
  ]);
}


function renderLocalBackupPanel() {
  const fileInput = el("input", "local-backup-file");
  fileInput.type = "file";
  fileInput.accept = ".json,application/json";
  fileInput.setAttribute("aria-label", "选择本地存档");
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    localBackupCandidate = null;
    try {
      localBackupCandidate = await readLocalBackupFile(file);
      localBackupMessage = localBackupCandidate.replay ? `回放校验通过，包含 ${localBackupCandidate.replay.entries.length} 条操作记录；请核对进度后恢复。` : "文件校验通过，请核对进度后恢复。";
    } catch (error) {
      localBackupMessage = "读取失败：" + error.message + " 当前进度已保留。";
    }
    render();
  });
  const panel = el("section", "local-backup-panel", [
    el("h3", "", "本地备份"),
    el("p", "muted", "本地存档和本局回放文件均可恢复进度。需要保留完整操作历史时，请下载并恢复本局回放。"),
    button("下载本地存档", "ghost", () => {
      const url = URL.createObjectURL(new Blob([encodeSave(state)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url; link.download = "xuanlu-save-" + Date.now() + ".json"; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      localBackupMessage = "已生成当前进度的本地备份。";
      render();
    }),
    ...(game.getReplay().entries.length > 0 ? [downloadReplayButton()] : []),
    field("选择存档文件", fileInput),
  ]);
  const message = el("p", "local-backup-message", localBackupMessage);
  message.setAttribute("role", "status");
  panel.append(message);
  if (localBackupCandidate) {
    const candidate = localBackupCandidate.state;
    const runText = candidate.run ? "，" + difficultyLabel(candidate.run) + "第 " + candidate.run.floor + " 层" : "，未开始行旅";
    panel.append(el("p", "", "将恢复：行旅 " + candidate.meta.totalRuns + "，通关 " + candidate.meta.wins + "，残魂 " + candidate.meta.soul + runText + "。恢复会替换当前进度。"));
    panel.append(el("div", "actions", [
      button("恢复该存档", "primary", () => {
        try {
          game.replaceState(candidate, { source: "localBackup", resumeReplay: localBackupCandidate.replay });
        } catch (error) {
          localBackupMessage = "恢复失败：" + error.message;
          render();return;
        }
        impactFeedback.clear("local-backup");
        selectedTargetUid = null; detailInfo = null; pileInfo = null; progressionOpen = false;
        localBackupCandidate = null;
        localBackupMessage = "已恢复本地存档。";
        render();
      }),
      button("取消恢复", "ghost", () => {
        localBackupCandidate = null; localBackupMessage = "已取消，当前进度未变。"; render();
      }),
    ]));
  }
  return panel;
}

function renderRunPanel(run) {
  const panel = el("aside", "run-panel");
  panel.dataset.uiScroll = "run-panel";

  // Difficulty badge
  const diffLabel = difficultyLabel(run);
  const diffBadge = el("span", "difficulty-badge", diffLabel);

  // 行旅符 virtual relic for beginner mode
  const travelBadge = run.difficulty === DIFFICULTY_BEGINNER
    ? el("span", "relic-badge travel-talisman", "行旅符")
    : null;
  if (travelBadge) travelBadge.title = "入门难度专属。每场战斗开始时触发行旅护持，并根据牌组倾向提供小幅扶助。";

  const maxFloor = run.trueMartial ? TRUE_MARTIAL_MAX_FLOOR : MAX_FLOOR;
  const actionColumn = renderPlayerActionColumn(run);

  // HF6: filter nulls before native DOM append — prevents "null" text
  panel.append(...[
    el("div", "floor-head", [
      el("h2", "", `第 ${run.floor}/${maxFloor} 层`),
      actionColumn,
    ]),
    el("div", "run-mode-row", [diffBadge, travelBadge].filter(Boolean)),
    el("div", "player-live-row", [
      renderPlayerResourceBars(run),
      renderCombatStatusOverview(run.statuses, "player", "我方"),
    ]),
  ].filter(Boolean));
  return panel;
}

// HF5: mobile-only compact horizontal player summary
function renderMobileRunSummary(run) {
  const maxFloor = run.trueMartial ? TRUE_MARTIAL_MAX_FLOOR : MAX_FLOOR;
  const diffLabel = difficultyLabel(run);
  return el("div", "mobile-run-summary", [
    el("div", "ms-top", [
      el("span", "ms-floor", `第${run.floor}/${maxFloor}层`),
      el("span", "difficulty-badge", diffLabel),
    ]),
    el("div", "ms-vitals player-live-row", [
      renderPlayerResourceBars(run),
      renderCombatStatusOverview(run.statuses, "player", "我方"),
    ]),
  ].filter(Boolean));
}

function renderMobileRunTools(run) {
  const menu = el("details", "mobile-tools-menu", [
    el("summary", "", "更多"),
    el("div", "mobile-tools-content", [
      el("p", "mobile-tools-meta", `残魂 ${state.meta.soul} · 行旅 ${state.meta.totalRuns} · 通关 ${state.meta.wins}`),
      el("div", "mobile-run-tools", [
        el("span", "mobile-tool-value", `金 ${run.gold ?? 0}`),
        el("span", "mobile-tool-value", `刷新 ${run.rollsUsed ?? 0}/${run.rollsMax ?? 3}`),
        button("修行", "mobile-run-tool-button", () => { progressionOpen = true; render(); }),
        button("存档", "mobile-run-tool-button", () => { cloudOpen = true; render(); }),
        rulesButton(run, true),
        animationSpeedButton(true),
        button("放弃", "mobile-run-tool-button", () => dispatch({ type: "abandonRun" })),
      ]),
    ]),
  ]);
  menu.dataset.uiDisclosure = "run-tools";
  menu.addEventListener('keydown', event => { if (event.key === 'Escape') { menu.open = false; menu.querySelector('summary').focus({ preventScroll: true }); } });
  return menu;
}

function renderPlayerActionColumn(run, extraClass = "") {
  return el("div", `player-action-column ${extraClass}`.trim(), [
    renderGoldStrip(run),
    renderPlayerRollStrip(run),
    el("div", "floor-actions", [
      button("修行", "ghost micro", () => { progressionOpen = true; render(); }),
      button("存档", "ghost micro", () => { cloudOpen = true; render(); }),
      rulesButton(run),
      button("放弃", "danger micro", () => dispatch({ type: "abandonRun" })),
    ]),
  ]);
}

function renderGoldStrip(run) {
  return el("div", "player-gold-strip player-gold-slot", [
    uiIcon("ui-gold.svg", "金", "uiimg-stat-icon"),
    el("strong", "", String(run.gold ?? 0)),
  ]);
}

function renderPlayerRollStrip(run) {
  return el("div", "player-roll-strip", `刷新 ${run.rollsUsed ?? 0}/${run.rollsMax ?? 3}`);
}

function renderPlayerResourceBars(run) {
  const hpPercent = Math.max(0, Math.round((run.hp / run.maxHp) * 100));
  const block = Math.max(0, run.combat?.block ?? 0);
  const blockPercent = Math.min(100, Math.round((block / 24) * 100));
  return el("div", "player-resource-bars", [
    meter(hpPercent, `${run.hp}/${run.maxHp}`, "player-resource-meter player-hp-meter"),
    meter(blockPercent, `格挡 ${block}`, block > 0 ? "player-resource-meter player-block-meter active" : "player-resource-meter player-block-meter"),
  ]);
}

function runRulesInfo(run) {
  const lines=[blockDecayExplanation(run),`按当前 ${run.combat?.block??0} 点格挡计算，下回合开始自然减少 ${blockDecayForRun(run,run.combat?.block??0)} 点；敌方攻击和持续伤害会另行消耗。`,
    '战后清除你的灵气、战意、荆棘。其他状态依各自结算规则保留或消退。'];
  if (usesC6CardCycle(run)) lines.push('出牌先结算再进弃牌堆；每回合最多将弃牌堆洗回 1 次，回合开始恢复次数。抽牌无法让正在结算的牌抽回自己。');
  if(locksExchangeReplacements(run))lines.push('主动换牌补进来的牌本回合不能再换，仍可正常出牌或保留。新回合重置换牌资格；有费用的普通抽牌不受此限制。');
  if (usesC7Rhythm(run)) lines.push('真武每回合补到 6 张，不能超过当前手牌容量；超过 6 的容量用于额外抽牌。可自选保留 2 张，其余在回合结束进入弃牌堆。', '每张实体牌每回合可主动换一次，重抽仍不能再换；换牌只从抽牌堆补牌，不触发洗牌。普通抽牌仍遵循每回合一次洗牌。', '最多将 1 点未用能量留给下一回合。战后仅清除灵气、荆棘、战意；流血、毒瘴、灼烧等持续状态保留，进入下一战继续结算。');
  if (usesC6Regular(run)) lines.push('每回合未打出的牌进入弃牌堆，重新抽 5 张；手牌上限用于额外抽牌，不再决定回合抽牌量。战后不保留手牌。', '首领带领护卫共同作战。敌人的护身或施咒接在轻击之后；意图展示完整连招，眩晕、禁锢或离间可以阻止连招。');
  if(usesC8Rules(run)&&!run.trueMartial)lines.push('牌组中至少有4张法术牌时，每回合首次触发天劫，获得6点格挡。');
  if(usesC8P3Rules(run)&&run.difficulty!=='beginner'&&!(usesC8P6Rules(run)&&run.trueMartial))lines.push('敌方流血在行动前结算后减少1层；被卡牌击中引爆时，每段攻击后消耗2层。凝滞照常保护消耗，攻击、留层汲血之间需要取舍。');
  if(usesC8P3Rules(run)&&run.difficulty!=='beginner')lines.push(`箓印对直接施加雷痕的额外加层最多1层。当前天劫每${tribulationThresholdForRun(run)}层触发，造成${tribulationDamageForRun(run)}点无视格挡的伤害；雷火烙印与诅咒追加伤害。`);
  if(usesC8P5Rules(run)&&['regular','hard'].includes(run.difficulty))lines.push('汲血结算后消耗每名供血敌人25%的流血，向上取整；满血仍支付，凝滞不能免除。软骨烟先检查敌阵已有毒瘴才提供格挡，再施加毒瘴。');
  if(usesC8P5Rules(run)&&run.trueMartial)lines.push('融合牌与单独的毒爆遵循同一消耗：每次引爆后扣除目标一半毒瘴，向上取整，凝滞不免耗。九天雷劫以12层雷痕触发天劫。'+(usesC8P8Rules(run)?'每次触发时，灵气至少3层则自动消耗3层，造成120点雷伤；不足时仍造成60点。群攻逐个目标支付。':'每次造成120点雷伤。')+'');
  if(usesC8P9Rules(run)&&run.trueMartial)lines.push('毒牙先消耗目标已有的6层毒瘴换取5点基础格挡；不足时不换盾，再施加6层毒瘴。凝滞不免除支付，箓印加盾仅在成功支付后生效。');
  if(usesC8P8Rules(run)&&['regular','hard'].includes(run.difficulty))lines.push('血魔小誓先从目标原有的流血汲血，再铺血和攻击；首次铺血不提供回复，仍支付3点生命。');
  if(usesC8P7Rules(run)&&['regular','hard'].includes(run.difficulty))lines.push((usesC8P9Rules(run)?'软骨烟仅从毒瘴最多的一名敌人支付25%毒瘴换盾，其他敌人的毒层保留；':'软骨烟以每名中毒敌人25%的毒瘴换取格挡，')+'向上取整，凝滞不免耗，然后追加毒瘴。缚妖索可追击破控恢复或脆化目标，额外8点伤害，但不能在恢复期间施加禁锢。');
  if(usesC8P7Rules(run)&&run.trueMartial)lines.push('引雷诀零费施加2层雷痕，不再生成灵气；雷符施加3层雷痕并提供直伤和灵气；唤雷术施加4层雷痕。三者各有职责，天劫仍按当前阈值自动触发。');
  if(usesC8P6Rules(run)&&run.trueMartial)lines.push('敌方流血在行动前结算后减少1层，凝滞可保留自然减少。卡牌每段命中引发追伤后消耗25%流血（向上取整，至少2层，不足扣到0）；凝滞不免除这项消耗。所有汲血另支付每名供血敌人一半流血，满血也支付。'+(usesC8P8Rules(run)?'修罗心只将流血换取的基础回复翻倍，箓印等固定回复只加一次，成本只扣一次。':'修罗心仍使回复翻倍，成本只扣一次。')+'', '咒杀术对受控、破控恢复或心防崩裂的脆化目标额外造成17伤，同次不叠加。'+(usesC8P12Rules(run)?'玄龟甲在荆棘反击的本回合累计实际耗甲达到12点后，回补4点格挡。多次小攻击可合计，所有敌人共用每回合一次；下一回合重新累计。必须存活并消耗荆棘；护体独自挡住、格挡锁定未耗甲、持续伤害均不计入。':'玄龟甲在本回合首次实际耗甲至少12点的荆棘反击后回补4点格挡，必须存活并消耗荆棘。'));
  if(usesC8P5Rules(run)&&run.trueMartial)lines.push('真武阶段首领不会连续选择格挡意图；重复格挡会改为下一回合明确预告的基础攻击。当前已显示的意图照常结算，诅咒和灼烧仍可连续出现，控制照常生效。');
  if(usesC8P3Rules(run)&&['regular','hard'].includes(run.difficulty))lines.push('敌方毒瘴在行动后结算伤害，再消耗2层；凝滞可以保留。你的毒瘴仍按1层消耗，真武的毒瘴消耗不变。');
  if(usesC8P3Rules(run)&&!run.trueMartial)lines.push(`牌组至少4张非基础龟壳牌时，荆棘护身生效：${usesC8P12Rules(run)?`荆棘反击的本回合累计实际耗甲达到${C8P3_SHELL_GUARD_SPEND}点后，回补${C8P3_SHELL_GUARD}格挡。多次小攻击可合计，所有敌人共用每回合一次；下一回合重新累计。`:`本回合首次实际耗掉至少${C8P3_SHELL_GUARD_SPEND}格挡的荆棘反击后，回补${C8P3_SHELL_GUARD}格挡。每回合一次；`}护身咒不计入牌数。必须存活并消耗荆棘；护体独自挡住、控制空过、格挡锁定未耗甲、持续伤害均不计入。`);
  if(usesC8Rules(run)&&tuningForRun(run).cleanseInterval)lines.push(`每${tuningForRun(run).cleanseInterval}回合敌方回合结束、毒伤结算后，存活敌人的流血、毒瘴减半；控制不会推迟净化。你的持续状态按各自原规则结算。`);
  if(usesC8P2Rules(run)&&['regular','hard'].includes(run.difficulty))lines.push('第9层起的主线首领战，第6回合开始产生首领压迫：每回合递增1点，计入每次攻击对你的伤害。伤害预告已经计入；离间转攻同伴不获得这项额外加伤。压迫只属于本场战斗。');
  if(usesC8P2Rules(run))lines.push('荆棘在你实际消耗格挡抵挡敌人攻击后反击：取当次耗甲的60%与荆棘×3的较小值，消耗1层。没受到攻击就不会自动反伤。主动群体反震以格挡换爆发，结算后消耗当前格挡20%；龟甲反震消耗25%。主动荆棘爆发结算后消耗25%荆棘；多目标共用一次成本。');
  if(controlBreakEnabled(run))lines.push(isRebalancedRules(run)?`心防崩裂后暂时免控；敌人正常行动 ${tuningForRun(run).controlRecoveryActions} 次即可再次受控。敌方状态区显示剩余次数。`:'旧行旅的心防崩裂免控持续本场战斗。');
  const limits=tuningForRun(run).controlSkipLimits;
  if(usesC8P10Rules(run)&&!run.trueMartial&&limits)lines.push('普通敌人、强敌和首领各自计算连控上限；随从不会继承首领上限，生命成长不改变身份。');
  if(limits)lines.push(`连续受控上限：首领${limits.boss}次、强敌${limits.elite}次、普通敌人${limits.normal}次。离间转攻同伴也计入；毒瘴、雷痕和诅咒不受破控恢复阻挡。`);
  return {key:'combat-rules',type:'combatRules',title:`${difficultyLabel(run)} · 战斗规则`,main:difficultyForRun(run).description,lines};
}

function rulesButton(run,mobile=false) {
  const node=button(mobile?'战斗规则':'规则',mobile?'mobile-run-tool-button':'ghost micro',()=>showDetail(runRulesInfo(run)));
  node.dataset.rulesOpener='true';return node;
}

function getStatusDisplayName(id) { return statusInfo[id]?.label ?? id; }

function renderArchetypePanel(run) {
  const dominant = dominantArchetype(run);
  const ranking = archetypeRanking(run).filter((item) => item.score > 0).slice(0, 3);

  return el("section", "archetype-panel", [
    el("div", "archetype-title", [
      el("strong", "", "构筑方向"),
      el("span", "", dominant ? `${styleLabel(dominant.style)} ${dominant.score}` : "未定"),
    ]),
    ranking.length
      ? el("div", "archetype-chips", ranking.map((item) => el("span", "", `${styleLabel(item.style)} ${item.score}`)))
      : el("p", "muted", "选择流派牌后，后续奖励会向它倾斜。"),
  ]);
}

function currentHandCount(run) {
  return run.combat?.hand.length ?? run.retainedHand?.length ?? 0;
}

function sortCardInstancesByFunction(cardInstances) {
  return [...cardInstances].sort((left, right) => compareCardDefinitions(cards[left.cardId], cards[right.cardId]));
}

function compareCardDefinitions(left, right) {
  return cardFunctionRank(left) - cardFunctionRank(right) || left.cost - right.cost || left.name.localeCompare(right.name, "zh-Hans");
}

function cardFunctionRank(definition) {
  const effects = definition.effects ?? [];
  if (effects.some((effect) => effect.type === "block" || effect.type === "shellReflect" || effect.status === "ward")) return 0;
  if (effects.some((effect) => ["damage","execute","intentCleave"].includes(effect.type))) return 1;
  if (effects.some((effect) => ["status", "amplifyDebuffs", "thunderMark", "bleedSiphon"].includes(effect.type))) return 2;
  if (effects.some((effect) => ["draw", "gainEnergy", "recoverDiscard"].includes(effect.type))) return 3;
  if (effects.some((effect) => ["heal", "cleanse"].includes(effect.type))) return 4;
  return 5;
}

function renderEnemy(enemy) {
  const isSelected = enemy.uid === selectedTargetUid;
  const card = el("article", `enemy ${isSelected ? "selected" : ""}`);
  const stageBackground = mapStageBackgroundForFloor(state.run?.floor);
  card.dataset.enemyUid = enemy.uid;
  card.dataset.hasStatuses = String(enemy.statuses.some(status => status.stacks > 0));
  card.dataset.mapStageKey = stageBackground.key;
  card.dataset.mapStageBackground = stageBackground.url;
  card.style.setProperty("--r5-map-stage-bg", `url("${assetUrl(stageBackground.url)}")`);
  const selectEnemy = () => {
    if (enemy.hp <= 0) return;
    selectedTargetUid = enemy.uid;
    render();
  };
  const hpPercent = Math.max(0, Math.round((enemy.hp / enemy.maxHp) * 100));
  const art = enemyBattleArt(enemy.enemyId);
  const battleUrl = art.url;

  const isAnchor = state.run?.combat?.flags?.trueMartialFormation?.anchorUid === enemy.uid && enemy.hp > 0;
  const battleImg = image(battleUrl, enemy.name);
  battleImg.className = "r5-enemy-battle";
  battleImg.loading = "eager";
  battleImg.dataset.enemyId = enemy.enemyId ?? "";
  battleImg.dataset.artKind = art.kind ?? "legacy-painting";
  battleImg.dataset.r5Battle = battleUrl ?? "";
  let portrait = battleImg;
  if (art.columns) {
    battleImg.className = "enemy-atlas-image";
    battleImg.style.width = `${art.columns * 100}%`;
    battleImg.style.height = `${art.rows * 100}%`;
    battleImg.style.left = `${-art.column * 100}%`;
    battleImg.style.top = `${-art.row * 100}%`;
    portrait = el("div", "r5-enemy-battle enemy-atlas", [el("div", "enemy-atlas-window", [battleImg])]);
    portrait.dataset.portraitCell = `${art.column},${art.row}`;
  }
  battleImg.onerror = () => {
    if (battleImg.dataset.fallbackApplied) return;
    battleImg.dataset.fallbackApplied = "true";
    const notice = el("div", "r5-enemy-battle art-unavailable", [el("strong", "", enemy.name), el("span", "", "画像未能载入")]);
    notice.setAttribute("role", "img");notice.setAttribute("aria-label", `${enemy.name}：画像未能载入，战斗信息仍可查看。`);
    portrait.replaceWith(notice);
  };
  // HF6: filter nulls
  card.append(...[
    portrait,
    el("div", "enemy-title", [el("h3", "", enemy.name), isAnchor ? el("span", "tm-anchor-badge", "阵眼") : null, renderIntentButton(enemy)].filter(Boolean)),
    meter(hpPercent, `${enemy.hp}/${enemy.maxHp}`, "hp-meter"),
    blockMeter(enemy.block),
    renderCombatStatusOverview(enemy.statuses, enemy.uid, enemy.name),
  ].filter(Boolean));

  if (enemy.hp <= 0) {
    card.classList.add("defeated");
  } else {
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-pressed", isSelected ? "true" : "false");
    card.title = isSelected ? "当前选中" : "点击选中";
    card.addEventListener("click", (event) => {
      if (event.target.closest("button")) return;
      selectEnemy();
    });
    card.addEventListener("keydown", (event) => {
      // Nested intent/status buttons retain their own keyboard activation.
      if (event.target !== card) return;
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      selectEnemy();
    });
  }

  return card;
}

function renderHand(run, combat) {
  const area = el("section", "hand-area");
  const cardsNode = el("div", "hand");
  const empty = combat.hand.length === 0;
  area.dataset.empty = String(empty);
  const endTurn = button("结束回合", "danger", () => dispatch({ type: "endTurn" }));
  endTurn.disabled = !validateAction(state, { type: "endTurn" }).ok;
  let turnActions=endTurn;
  if(usesC7Rhythm(run)){
    const amount=exchangeableUnretained(run).length;
    const exchange=button(`换掉未留牌 (${amount})`,"ghost hand-exchange-all",()=>dispatch({type:"exchangeUnretained"}));
    exchange.disabled=amount===0;exchange.title="一键弃一抽一，不动已留牌；每张实体牌本回合只能换一次。";
    turnActions=el("div","hand-turn-actions",[exchange,endTurn]);
  }

  const combatKey=`${run.seed}:${run.floor}:${combat.enemies.map(e=>e.uid).join("|")}`;
  for (const cardInstance of handMotion.reconcile(combatKey,combat.hand,pendingHandEvents,combat.flags.handDisplayOrder??[])) {
    const definition = cards[cardInstance.cardId];
    const costInfo = effectiveCardCost(run, definition);
    const canPlay = canPlayCard(definition, run);
    const rhythm=usesC7Rhythm(run), exchange=rhythm?canExchangeCard(run,cardInstance.uid):null;
    const canDiscard = rhythm ? exchange.ok : !combat.flags.discardedThisTurn && !run.pendingChoice;
    const play = () => {
      if (canPlay) {
        dispatch({
          type: "playCard",
          cardUid: cardInstance.uid,
          targetUid: selectedTargetUid,
        });
      }
    };
    const node = renderCard(definition, play, { costInfo });
    attachLongPressDetail(node, definition);
    node.setAttribute("aria-disabled", String(!canPlay));

    if (!canPlay) {
      node.classList.add("disabled");
    }

    const discard = button(rhythm ? (canDiscard?"换牌":exchange.code==="cardAlreadyExchanged"?"本回合已换":exchange.code==="exchangeReplacementLocked"?"补进牌·下回合可换":"无牌可换") : canDiscard ? "弃置+抽" : run.pendingChoice ? "先完成选择" : "本回合已用完", canDiscard ? "ghost small discard-action" : "ghost small discard-action disabled", () => {
      if (canDiscard) dispatch({ type: "discardHandCard", cardUid: cardInstance.uid });
    });
    discard.disabled = !canDiscard;
    discard.title=rhythm?(exchange.text??(locksExchangeReplacements(run)?"弃一抽一；此牌和补进来的牌本回合都不能再换；不触发洗牌。":"弃一抽一；此牌本回合只能换一次；换牌不触发洗牌。")):run.pendingChoice?"先完成当前选择，再操作手牌。":combat.flags.discardedThisTurn?"每回合共可弃一抽一一次；本回合次数已用完，下回合恢复。":"每回合共可弃一抽一一次；当前还可使用。";
    const actions=el("div","hand-card-actions",[discard]);
    if(rhythm){
      const kept=(combat.flags.retainedCardUids??[]).includes(cardInstance.uid);
      const retain=button(kept?"已留牌":"留牌","ghost small retain-action",()=>dispatch({type:"toggleRetainCard",cardUid:cardInstance.uid}));
      retain.setAttribute("aria-pressed",String(kept));retain.disabled=!canRetainCard(run,cardInstance.uid);retain.title="标记回合结束时要保留的手牌，最多两张；换牌或新回合开始后取消标记。";actions.append(retain);
    }
    const slot = el("div", "hand-card-slot", [node, actions]);
    slot.dataset.cardUid=cardInstance.uid;slot.dataset.retained=String((combat.flags.retainedCardUids??[]).includes(cardInstance.uid));
    cardsNode.append(slot);
  }

  // Explicit whole-card navigation also exposes controls on partially visible
  // cards to mouse and keyboard users, without relying on a clipped hit target.
  const scrollHand=direction=>{
    const slots=[...cardsNode.querySelectorAll('.hand-card-slot')],limit=Math.max(0,cardsNode.scrollWidth-cardsNode.clientWidth);
    const first=slots[0]?.offsetLeft??0,points=[...new Set([0,...slots.map(slot=>Math.min(limit,Math.max(0,slot.offsetLeft-first))),limit])].sort((a,b)=>a-b);
    const position=cardsNode.scrollLeft,target=direction>0?points.find(x=>x>position+2):points.findLast(x=>x<position-2);
    if(target!==undefined)cardsNode.scrollTo({left:target,behavior:'instant'});
  };
  const previous=button('←','ghost small',()=>scrollHand(-1)),next=button('→','ghost small',()=>scrollHand(1));
  previous.dataset.handDirection='previous';next.dataset.handDirection='next';
  previous.setAttribute('aria-label','查看前面的手牌');next.setAttribute('aria-label','查看后面的手牌');
  previous.title='查看前面的手牌';next.title='查看后面的手牌';
  const scrollHeader=el('div','hand-scroll-head',[el('div','hand-swipe-hint','左右滑动查看更多手牌'),el('div','hand-scroll-controls',[previous,next])]);

  area.append(
    el("div", "hand-head", [
      el("div", "", [el("h2", "", `⚡${run.energy}/${effectiveMaxEnergy(run)} 手牌 ${combat.hand.length}/${run.handLimit ?? 5}`), ...(usesC6CardCycle(run) ? [el("small", "turn-draw-rule", `${usesC7Rhythm(run) ? `补到 ${Math.min(6,run.handLimit ?? 5)} 张 · 留牌 ${(combat.flags.retainedCardUids??[]).filter(uid=>combat.hand.some(c=>c.uid===uid)).length}/2 · 未用能量最多蓄 1 点 · ` : usesC6Regular(run) ? "每回合更新 5 张 · " : ""}本回合洗牌剩余 ${1-(combat.flags.reshufflesThisTurn ?? 0)}/1`)] : []), ...(!usesC7Rhythm(run) ? [el("div", "", [el("small", "turn-draw-rule", `弃一抽一：本回合剩余 ${combat.flags.discardedThisTurn ? 0 : 1}/1`)])] : []), renderPileStrip(run, combat), renderMobilePlayerStrip(run)]),
      empty ? null : turnActions,
    ].filter(Boolean)),
    ...(empty ? [createEmptyHand(run, [button("查看抽牌堆", "ghost", () => showPile("抽牌堆", combat.drawPile)), endTurn])] : [scrollHeader, cardsNode]),
  );

  return area;
}

function attachLongPressDetail(node, definition) {
  cardGestureCleanups.add(attachCardDetailGesture(node, {
    onOpen: () => openDetail(detailForCard(definition)),
    suppressClick: () => { suppressCardClickUntil = Date.now() + 800; },
  }));
}

function renderMobilePlayerStrip(run) {
  return el("div", "mobile-player-strip", [
    el("div", "mobile-vitals", [
      el("span", "", `命 ${run.hp}/${run.maxHp}`),
      el("span", "", `挡 ${run.combat?.block ?? 0}`),
      el("span", "", `气 ${run.energy}/${effectiveMaxEnergy(run)}`),
    ]),
    renderCombatStatusOverview(run.statuses, "player", "我方"),
  ]);
}

// UI2: get effective card data for current game mode
function effectiveCardData(definition) {
  return cardDefinitionForRun(state.run, definition);
}

function renderCard(definition, onClick, options = {}) {
  const node = el("button", `game-card rarity-${definition.rarity} uiimg-card-shell card-shell-xxt`);
  node.type = "button";
  node.dataset.rarity = cardFrameRarity(definition.rarity);
  node.dataset.tone = cardVisualTone(definition);
  node.addEventListener("click", (event) => {
    if (Date.now() < suppressCardClickUntil) {
      event.preventDefault();
      return;
    }
    onClick(event);
  });
  const modeDefinition=effectiveCardData(definition),printedCost=modeDefinition.cost;
  const displayCost = options.costInfo?.cost ?? Math.max(0, printedCost - (definition.energyDiscount ?? 0));
  const costText = options.costInfo?.firstFree ? `免/${printedCost}` : displayCost === printedCost ? `${printedCost}` : `${displayCost}/${printedCost}`;
  node.dataset.discounted = String(displayCost !== printedCost);
  const costBadge = el("span", "card-cost", costText);
  costBadge.dataset.printedCost=String(printedCost);
  costBadge.title = options.costInfo?.firstFree?`本战首张洪荒牌免耗（同派共用一次），牌面费用 ${printedCost}`:displayCost !== printedCost ? `实际消耗 ${displayCost} 点能量，牌面费用 ${printedCost}` : `消耗 ${displayCost} 点能量`;
  if(modeDefinition.energyDiscountPerTurn===1)costBadge.title+=options.costInfo?(options.costInfo.intrinsicReduced?'；本回合轻耗可用，同名牌共用一次。':'；本回合轻耗已用，下回合恢复。'):'；每回合首张同名牌享受轻耗，其余按牌面费用。';
  costBadge.setAttribute("aria-label", costBadge.title);
  const cardText = modeDefinition.text;
  const cardArtImg = createCardArtwork(definition.id, definition.name, { className: "r3-card-art r5-card-art" });
  node.append(
    cardArtImg,
    el("span", "card-rarity", rarityInfo[definition.rarity].label),
    el("strong", "", definition.name),
    costBadge,
    el("p", "card-body", cardText),
    renderCardFooter(definition),
  );
  return node;
}

function cardVisualTone(definition) {
  const effects = effectiveCardData(definition).effects ?? [];
  if (effects.some((effect) => effect.status === "poison")) return "poison";
  if (effects.some((effect) => effect.status === "burn")) return "burn";
  if (effects.some((effect) => effect.status === "thunderMark" || effect.type === "triggerThunder")) return "thunder";
  if (effects.some((effect) => effect.status === "spikes")) return "thorn";
  if (effects.some((effect) => effect.type === "block" || effect.status === "blockShield" || effect.status === "ward")) return "guard";
  if (effects.some((effect) => ["damage", "execute", "bleedBurst"].includes(effect.type))) return "attack";
  if (effects.some((effect) => ["draw", "gainEnergy", "recoverDiscard"].includes(effect.type))) return "ritual";
  return "mural";
}

function detailForCard(definition) {
  const style = definition.style ? styleInfo[definition.style]?.label ?? definition.style : "通用";
  const grade = definition.grade ? gradeInfo[definition.grade] ?? `${definition.grade} 阶` : "无阶";
  const mythBoost = cardMythBoost(state.run, definition, state.meta);
  const costInfo = effectiveCardCost(state.run, definition);
  const effectiveCostLine = costInfo.firstFree
    ? `当前费用：首张洪荒牌免费（原 ${definition.cost}）`
    : costInfo.cost !== definition.cost
      ? `当前费用：${costInfo.cost}/${definition.cost}`
      : `费用：${definition.cost}`;
  const perkLines = (definition.mythTags ?? [])
    .filter((tag) => hasMythMasteryPerk(state.run ?? state.meta, tag, state.meta))
    .map((tag) => MYTH_MASTERY_PERKS[tag]?.text)
    .filter(Boolean);
  const mythLine = mythBoost.active
    ? `箓印：${mythBoost.tag} ${mythBoost.level}/${MYTH_MASTERY_MAX}，数值 +${mythBoost.numericBonus}，状态 +${mythBoost.statusBonus}；卡面注明的固定值与加成上限优先。`
    : mythBoost.level > 0
      ? `箓印：${mythBoost.tag} ${mythBoost.level}/${MYTH_MASTERY_MAX}，此牌没有可加成的战斗数值`
    : "箓印：当前未生效";
  return {
    key: `card:${definition.id}`,
    type: "卡牌详情",
    title: definition.name,
    main: effectiveCardData(definition).text,
    lines: [
      effectiveCostLine,
      ...(definition.energyDiscount ? [effectiveCardData(definition).energyDiscountPerTurn===1
        ? `轻耗 ${definition.energyDiscount}：每回合首张同名牌减费，同名牌共用一次；灵气承载按牌面 ${definition.cost} 费计算。`+(state.run?.combat?(costInfo.intrinsicReduced?'本回合轻耗尚未使用。':'本回合轻耗已用，下回合恢复。'):'')
        : `轻耗 ${definition.energyDiscount}：少消耗能量，灵气承载仍按牌面 ${definition.cost} 费计算。`] : []),
      `品级：${rarityInfo[definition.rarity].label}`,
      `流派：${style} / ${grade}`,
      `功能：${cardFunctionLabel(definition)}`,
      `效果：${cardEffectLabels(definition).join("，") || "无"}`,
      ...(usesC7Rhythm(state.run) && definition.id === "bloodFang" ? [
        "汲血固定回复 6 生命，不受箓印数值加成；同一目标每回合只汲取一次。",
        mythBoost.active ? `箓印：${mythBoost.tag} ${mythBoost.level}/${MYTH_MASTERY_MAX}，后续施加流血的层数 +${mythBoost.statusBonus}` : mythLine,
      ] : [mythLine]),
      ...perkLines,
      `神话标签：${definition.mythTags.join(" / ")}`,
    ],
  };
}

function renderCardStyle(definition) {
  if (!definition.style && !definition.grade) {
    return el("div", "style-badges", []);
  }

  return el("div", "style-badges", [
    definition.style ? el("span", "", styleInfo[definition.style]?.label ?? definition.style) : null,
    definition.grade ? el("span", "", gradeInfo[definition.grade] ?? `${definition.grade} 阶`) : null,
  ].filter(Boolean));
}

function renderCardFooter(definition) {
  const styleLabels = [
    definition.style ? styleInfo[definition.style]?.label ?? definition.style : null,
    definition.grade ? gradeInfo[definition.grade] ?? `${definition.grade} 阶` : null,
  ].filter(Boolean);
  const effectLabels = cardEffectLabels(definition);
  const tagItems = [
    ...styleLabels.map((label) => ({ label, type: "style" })),
    ...effectLabels.map((label) => ({ label, type: "effect" })),
  ];
  const visibleTags = tagItems.slice(0, 2);
  const hiddenTags = tagItems.slice(2);
  const fullDetail = [
    ...tagItems.map((item) => item.label),
    ...(definition.mythTags ?? []),
  ].filter(Boolean).join(" / ");

  const tagRow = el("div", "card-tag-row", visibleTags.map((item) => el("span", `card-tag-chip card-tag-${item.type}`, item.label)));
  if (hiddenTags.length > 0) {
    const overflow = el("span", "card-tag-chip card-tag-overflow", `+${hiddenTags.length}`);
    overflow.title = fullDetail;
    overflow.setAttribute("aria-label", `完整标签：${fullDetail}`);
    overflow.addEventListener("pointerdown", (event) => event.stopPropagation());
    overflow.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      suppressCardClickUntil = Date.now() + 250;
      showDetail(detailForCard(definition));
    });
    tagRow.append(overflow);
  }

  const source = el("span", "myth-tags card-source-xxt", (definition.mythTags ?? []).join(" / "));
  source.title = fullDetail;
  return el("div", "card-footer-xxt", [tagRow, source]);
}

function canPlayCard(definition, run) {
  const costInfo = effectiveCardCost(run, definition);
  if (run.energy < costInfo.cost) return false;
  if (definition.id === "meditate" && run.energy >= effectiveMaxEnergy(run)) return false;
  return true;
}

function renderRewardChoice(reward) {
  if (reward.type === "card") {
    const definition = cards[reward.value];
    const node = renderCard(definition, () => dispatch({ type: "chooseReward", rewardId: reward.id }));
    if (reward.growthHint) node.append(el("p", "reward-growth-hint", reward.growthHint));
    const outcome = cardRewardOutcome(state.run, definition);
    if (outcome.full) {
      node.append(el("span", "reward-capacity-note", `牌组已满 · 选择后转为 ${outcome.gold} 金`));
    }
    return node;
  }

  if (reward.type === "relic") {
    const relic = {...relics[reward.value],text:relicTextForRun(state.run,reward.value)};
    const paidBloodContract=reward.bloodSacrifice&&usesC7Rhythm(state.run)&&reward.value==='bloodContract';
    const effectText=paidBloodContract?relic.text.replace('获得时最大生命降低20%；','生命上限代价已计入本次血祭；'):relic.text;
    const rewardText=reward.bloodSacrifice&&usesC7Rhythm(state.run)?`献祭 20% 生命上限（不再额外扣半血）。获得真武遗物：${relic.name}；${paidBloodContract?'血契的获得代价只扣这一次。':'仍须承担遗物自身代价。'}`:(reward.text||relic.text);
    const node = el("button", `relic-choice rarity-${relic.rarity}`);
    node.type = "button";
    node.addEventListener("click", () => {
      if(reward.bloodSacrifice&&usesC7Rhythm(state.run)){pendingBloodRite=reward;render();}
      else dispatch({ type: "chooseReward", rewardId: reward.id });
    });
    // V3.1: show blood sacrifice label/text if present
    node.append(
      el("span", "card-rarity", reward.bloodSacrifice ? "血祭" : rarityInfo[relic.rarity].label),
      el("strong", "relic-title", [uiIcon("ui-relic.svg", "relic", "uiimg-inline-icon"), el("span", "", reward.label || relic.name)]),
      el("p", "", rewardText)
    );
    node.dataset.relicId = reward.value;
    node.dataset.bloodSacrifice = String(Boolean(reward.bloodSacrifice));
    if (reward.bloodSacrifice || reward.text && reward.text !== relic.text) node.append(el("p", "relic-effect", effectText));
    const preview = previewRelicVitals(state.run, reward);
    node.dataset.hpAfter = String(preview.hp);
    node.dataset.maxHpAfter = String(preview.maxHp);
    if (preview.hpLoss || preview.maxHpLoss) node.append(el("p", "relic-cost-preview", "选择后：生命 " + preview.hp + "/" + preview.maxHp + " · 生命上限减少 " + preview.maxHpLoss));
    if(state.run.trueMartial&&usesC7Rhythm(state.run)){
      const entry=previewCombatEntry(state,{hp:preview.hp,maxHp:preview.maxHp,relic:reward.value});
      node.dataset.entryPreviewed='true';node.dataset.entryHpAfter=String(entry.hp);node.dataset.entryFatal=String(entry.fatal);
      node.append(el('p',entry.fatal?'entry-preview-danger':'relic-entry-preview',`拿取后预计入场：${entry.hp}/${entry.maxHp}${entry.fatal?' · 入场即死亡':`（再损失 ${entry.hpLoss}）`}`));
    }
    return node;
  }

  if (reward.type === "specialFragment") {
    const node = el("button", "relic-choice rarity-legendary");
    node.type = "button";
    node.addEventListener("click", () => dispatch({ type: "chooseReward", rewardId: reward.id }));
    node.append(el("span", "card-rarity", "异兆"), el("strong", "relic-title", [uiIcon("ui-reward.svg", "reward", "uiimg-inline-icon"), el("span", "", "玄箓残片")]), el("p", "", "特殊通关目标进度 +1。普通遗物不会触发特殊通关。"));
    return node;
  }

  if (reward.type === "gold") {
    const node = el("button", "primary reward-gold-choice", [uiIcon("ui-gold.svg", "gold", "uiimg-inline-icon"), el("span", "", `获得 ${reward.value} 金`)]);
    node.type = "button";
    node.addEventListener("click", () => dispatch({ type: "chooseReward", rewardId: reward.id }));
    return node;
  }

  if (reward.type === "purge") {
    const node = el("button", "relic-choice rarity-rare");
    node.type = "button";
    node.addEventListener("click", () => dispatch({ type: "chooseReward", rewardId: reward.id }));
    node.append(el("span", "card-rarity", "剔牌"), el("strong", "relic-title", [uiIcon("ui-reward.svg", "reward", "uiimg-inline-icon"), el("span", "", reward.label || "斩念机缘")]), el("p", "", reward.text || "剔除一张可删除牌。"));
    return node;
  }

  const healChoice=button(`回复 ${reward.value} 点生命`, "primary", () => dispatch({ type: "chooseReward", rewardId: reward.id }));
  if(reward.label)healChoice.prepend(el('strong','',reward.label+' · '));
  if(reward.text)healChoice.append(el('p','',reward.text));
  if(state.run.trueMartial&&usesC7Rhythm(state.run)){
    const hp=Math.min(state.run.maxHp,state.run.hp+reward.value),entry=previewCombatEntry(state,{hp});
    healChoice.dataset.hpAfter=String(hp);healChoice.dataset.maxHpAfter=String(state.run.maxHp);healChoice.dataset.entryPreviewed='true';healChoice.dataset.entryHpAfter=String(entry.hp);healChoice.dataset.entryFatal=String(entry.fatal);
    healChoice.append(el('p',entry.fatal?'entry-preview-danger':'relic-entry-preview',`疗伤后预计入场：${entry.hp}/${entry.maxHp}${entry.fatal?' · 仍会入场死亡':`（再损失 ${entry.hpLoss}）`}`));
  }
  return healChoice;
}

function renderBloodRitePrompt(){
  const reward=pendingBloodRite,run=state.run,preview=previewRelicVitals(run,reward);
  const effectText=reward.value==='bloodContract'&&usesC7Rhythm(run)?relicTextForRun(run,reward.value).replace('获得时最大生命降低20%；','生命上限代价已计入本次血祭；'):relicTextForRun(run,reward.value);
  const layer=el("div","blood-rite-layer"),panel=el("section","blood-rite-dialog");
  panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");panel.setAttribute("aria-label","确认血祭悟道");
  const cancel=button("再想想","ghost",()=>{pendingBloodRite=null;render();});
  const confirm=button(`献祭 ${preview.maxHpLoss} 点生命上限`,"danger",()=>{pendingBloodRite=null;dispatch({type:"chooseReward",rewardId:reward.id});});
  panel.append(el("h2","",`血祭悟道 · ${relics[reward.value].name}`),el("p","",`生命：${run.hp}/${run.maxHp} → ${preview.hp}/${preview.maxHp}`),el("p","",`永久失去 ${preview.maxHpLoss} 点生命上限。不会额外扣半血；遗物自身的持续代价仍然生效。`),el("p","",effectText),el("div","blood-rite-actions",[cancel,confirm]));
  panel.insertBefore(createEntryPreviewPanel(previewCombatEntry(state,{hp:preview.hp,maxHp:preview.maxHp,relic:reward.value}),{title:'拿取后的下一战',compact:true}),panel.lastElementChild);
  panel.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();pendingBloodRite=null;render();}else if(e.key==="Tab"){e.preventDefault();(document.activeElement===cancel?confirm:cancel).focus();}});
  layer.append(panel);requestAnimationFrame(()=>{if(layer.isConnected&&pendingBloodRite===reward&&!panel.contains(document.activeElement))cancel.focus();});return layer;
}

function renderRelics(ids) {
  if (ids.length === 0) {
    return el("p", "muted", "尚无遗物。");
  }

  return el(
    "div",
    "relic-list",
    ids.map((id) => {
      const relic = {...relics[id],text:relicTextForRun(state.run,id)};
      return el("div", `relic rarity-${relic.rarity}`, [el("strong", "relic-title", [uiIcon("ui-relic.svg", "relic", "uiimg-inline-icon"), el("span", "", relic.name)]), el("span", "", relic.text)]);
    }),
  );
}

function renderStatusLine(label, statuses) {
  return el("div", "status-line", [el("span", "muted", label), renderStatusChips(statuses)]);
}

function renderCombatStatusOverview(statuses, ownerKey, ownerName) {
  return createStatusOverview({ statuses, ownerKey, ownerName, run: state.run, onOpen: (selectedId, opener) => {
    const key = `${ownerKey}:${selectedId ?? "all"}`;
    if (detailInfo?.type === "combatStatuses" && detailInfo.openerKey === key) return closeCombatStatusDetail();
    const rect = opener.getBoundingClientRect();
    detailInfo = { type: "combatStatuses", ownerKey, ownerName, selectedId, openerKey: key,
      anchor: { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left } };
    render();
  }});
}

function closeCombatStatusDetail() {
  const key = detailInfo?.openerKey;
  detailInfo = null; render();
  if (key) requestAnimationFrame(() => {
    [...document.querySelectorAll("[data-status-opener]")].find(n => n.dataset.statusOpener === key && n.getClientRects().length)?.focus({ preventScroll: true });
  });
}

function renderLog(log) {
  const content = el("div", "combat-log-content", [...log].reverse().map((line) => el("p", "", line)));
  content.tabIndex = 0; content.setAttribute('role', 'region'); content.setAttribute('aria-label', '完整战斗记录，最新在前');
  content.dataset.uiScroll = 'combat-log';
  const panel = el("details", "log", [el("summary", "", `战斗记录 · ${log.length} 条`), content]);
  panel.dataset.uiDisclosure = 'combat-log';
  return panel;
}

function renderActionBanner(log) {
  const lines = log.slice(-2).reverse();
  return el("section", "action-banner", [el("span", "muted", "刚刚"), ...lines.map((line, index) => el("strong", index === 0 ? "latest-action" : "", line))]);
}

function renderPlayerVitals(run) {
  const hpPercent = Math.max(0, Math.round((run.hp / run.maxHp) * 100));
  return el("section", "vitals", [
    el("div", "vital-head", [el("strong", "", "自身"), el("span", "", `${run.hp}/${run.maxHp}`)]),
    meter(hpPercent, `${run.hp}/${run.maxHp}`, "hp-meter"),
    blockMeter(run.combat?.block ?? 0),
  ]);
}

function renderGoalPanel(run) {
  const progress = goalProgress(run);
  const goal = run.goal ?? createRunGoal(run.seed);
  const specialText = progress.specialActive
    ? `特殊：${goal.special.title}（残片 ${progress.special}）`
    : `特殊：${goal.special.title}（本局未显，约十局一现）`;
  return el("section", "goal-panel", [
    el("div", "goal-title", [el("strong", "", "本局目标"), el("span", "", `${progress.targetMinutes} 分钟`)]),
    el("p", "", `主线：${goal.main.title}（${progress.floor}）`),
    el("p", "", specialText),
  ]);
}

function renderPileStrip(run, combat) {
  return el("div", "pile-strip", [
    button(`牌组 ${run.deck.length}/${run.deckLimit ?? 30}`, "pile-button", () => showPile("完整牌组", run.deck)),
    button(`抽牌堆 ${combat.drawPile.length}`, "pile-button", () => showPile("抽牌堆", combat.drawPile)),
    el("span", "", `手 ${combat.hand.length}/${run.handLimit ?? 5}`),
    button(`弃/回收 ${combat.discardPile.length}`, "pile-button", () => showPile("弃牌堆", combat.discardPile)),
  ]);
}

function showPile(title, cardInstances) {
  pileInfo = {
    title,
    cards: cardInstances.map((card) => card.cardId),
  };
  render();
}

function renderPilePanel(info) {
  const grouped = groupCardIds(info.cards);
  return el("aside", "pile-panel", [
    el("div", "detail-head", [
      el("div", "", [el("span", "muted", `${info.cards.length} 张`), el("h2", "", info.title)]),
      button("关闭", "ghost small", () => {
        pileInfo = null;
        render();
      }),
    ]),
    grouped.length ? el("div", "pile-list", grouped.map(renderPileRow)) : el("p", "muted", "此牌堆暂时为空。"),
  ]);
}

function renderPileRow(item) {
  const definition = cards[item.cardId];
  return el("div", "pile-row", [
    el("strong", "", definition.name),
    el("span", "", `${rarityInfo[definition.rarity].label}${definition.style ? ` / ${styleInfo[definition.style]?.label ?? definition.style}` : ""}`),
    el("em", "", `x${item.count}`),
  ]);
}

function groupCardIds(cardIds) {
  const counts = new Map();
  for (const cardId of cardIds) {
    counts.set(cardId, (counts.get(cardId) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([cardId, count]) => ({ cardId, count }))
    .sort((left, right) => compareCardDefinitions(cards[left.cardId], cards[right.cardId]));
}

function renderDiscardPickPanel(run) {
  const choice = run.pendingChoice;
  const combat = run.combat;
  const options = sortCardInstancesByFunction(combat.discardPile.filter((card) => canRecoverDiscardCard(card, choice)));
  return el("aside", "discard-pick-panel", [
    el("div", "detail-head", [
      el("div", "", [el("span", "muted", "弃牌回收"), el("h2", "", choice.title)]),
      button("跳过", "ghost small", () => dispatch({ type: "cancelDiscardPick" })),
    ]),
    renderMobilePlayerStrip(run),
    el("p", "detail-main discard-pick-instruction", options.length
      ? "点选下方一张卡牌，即可将它取回手牌。不想回收可点右上角“跳过”。"
      : "本次没有可以取回的牌，可点右上角“跳过”继续。"),
    el(
      "div",
      "discard-pick-grid",
      options.length ? options.map((cardInstance) => {
        const definition = cards[cardInstance.cardId];
        const node = renderCard(definition, () => dispatch({ type: "pickDiscardCard", cardUid: cardInstance.uid }));
        node.classList.add("pick-card");
        // Pointer feedback also works on touch browsers that defer :active.
        // Only the existing click handler commits the recovery choice.
        node.addEventListener("pointerdown", () => node.classList.add("is-pressed"));
        for (const event of ["pointerup", "pointercancel", "pointerleave", "lostpointercapture"])
          node.addEventListener(event, () => node.classList.remove("is-pressed"));
        node.setAttribute("aria-label", `取回${definition.name}到手牌。${effectiveCardData(definition).text}`);
        node.append(el("span", "pick-card-action", "点选此牌 · 取回手牌"));
        return node;
      }) : [el("p", "empty-content-note", "暂无符合条件的回收牌。可以跳过本次选择，继续当前回合。")],
    ),
  ]);
}

function canRecoverDiscardCard(cardInstance, choice) {
  if (cardInstance.uid === choice.sourceUid) return false;
  const excluded = new Set(choice.excludeStyles ?? []);
  const style = cards[cardInstance.cardId]?.style;
  return !style || !excluded.has(style);
}

function renderPurgeOverlay(run) {
  const purge = run.pendingPurge;
  // Normalize: could be string (old) or object (new)
  let filter, remaining, label;
  if (typeof purge === "object" && purge !== null) {
    filter = purge.filter || "any";
    remaining = purge.remaining || 0;
    label = filter === "twoWithCurse" ? "洗髓令" : filter === "basic" ? "散功符" : "斩念符";
  } else {
    filter = typeof purge === "string" ? purge : "any";
    remaining = filter === "twoWithCurse" ? 2 : 1;
    label = filter === "twoWithCurse" ? "洗髓令" : filter === "basic" ? "散功符" : "斩念符";
  }

  const title = remaining > 0
    ? `还需剔除 ${remaining} 张`
    : `${label}`;
  const filterHint = filter === "basic" ? "只能选择基础牌（斩妖式/护身咒/黄符/调息）" : "选择任意可删除的牌";

  const deckCards = sortCardInstancesByFunction([...run.deck]);
  const canDelete = run.deck.length > MIN_DECK_SIZE;
  const basicIds = ["strike", "guard", "yellowCharm", "meditate"];
  const mayDelete = instance => {
    const definition = cards[instance.cardId];
    return canDelete && !definition?.undeletable && !definition?.isCurse && !UNDELETABLE_CARD_IDS.has(instance.cardId)
      && (filter !== "basic" || basicIds.includes(instance.cardId));
  };
  const hasEligibleCard = deckCards.some(mayDelete);

  return el("aside", "purge-overlay", [
    el("div", "detail-head", [
      el("div", "", [el("span", "muted", `剔牌 — ${label}`), el("h2", "", title)]),
      hasEligibleCard ? null : button("完成剔牌", "primary", () => dispatch({ type: "confirmPurge" })),
    ]),
    el("p", "detail-main", hasEligibleCard
      ? `${filterHint}（牌组至少保留 ${MIN_DECK_SIZE} 张）。`
      : canDelete ? "暂无符合条件的牌。可完成本次剔牌，继续行旅。" : `牌组仅剩 ${run.deck.length} 张，无法继续剔除。可完成本次剔牌，继续行旅。`),
    el("div", "purge-grid",
      deckCards.map((cardInstance) => {
        const definition = cards[cardInstance.cardId];
        const allowed = mayDelete(cardInstance);
        const node = renderCard(definition, () => {
          if (!canDelete || !allowed) return;
          dispatch({ type: "confirmPurge", cardUid: cardInstance.uid });
        });
        if (!allowed) { node.classList.add("disabled"); node.disabled = true; }
        node.classList.add("pick-card");
        return node;
      }),
    ),
    el("p", "muted", `牌组：${run.deck.length} 张 | 最低保留：${MIN_DECK_SIZE} 张`),
  ]);
}

function renderStatusChips(statuses) {
  const active = statuses.filter((status) => status.stacks > 0);
  if (active.length === 0) {
    return el("span", "empty-status", "无");
  }

  return el(
    "div",
    "status-chips",
    active.map((status) => {
      const node = el("button", `status-chip status-${status.id}`, [
        statusIcon(status.id),
        el("span", "status-chip-text", `${statusInfo[status.id]?.label ?? status.id} ${status.stacks}`),
      ].filter(Boolean));
      node.type = "button";
      node.dataset.status = status.id;
      node.addEventListener("click", () => showDetail(detailForStatus(status)));
      return node;
    }),
  );
}

function blockMeter(value) {
  const safeValue = Math.max(0, value);
  const percent = Math.min(100, Math.round((safeValue / 24) * 100));
  const node = meter(percent, `格挡 ${safeValue}`, safeValue > 0 ? "block-meter active" : "block-meter");
  return node;
}

function renderEffectBadges(definition) {
  return el("div", "effect-badges", cardEffectLabels(definition).slice(0, 3).map((label) => el("span", "", label)));
}

function cardEffectLabels(definition) {
  const labels = [];
  const mythBoost = cardMythBoost(state.run, definition, state.meta);
  if (mythBoost.active) {
    labels.push(`${mythBoost.tag}箓印 +${mythBoost.level}`);
  }
  for (const effect of effectiveCardData(definition).effects) {
    if (effect.type === "damage") labels.push(effect.controlledBonus?`伤害 ${effect.value} / 受控 +${effect.controlledBonus}`:`伤害 ${effect.value}`);
    if (effect.type === "intentCleave") labels.push(`伤害 ${effect.value} / 横扫消耗 ${effect.spend} 战意`);
    if (effect.type === "execute") labels.push(`斩杀 ${effect.threshold ?? 35}%`);
    if (effect.type === "block") labels.push(`格挡 ${effect.value}`);
    if (effect.type === "heal") labels.push(`回复 ${effect.value}`);
    if (effect.type === "draw") labels.push(`抽牌 ${effect.value}`);
    if (effect.type === "gainEnergy") labels.push(`能量 ${effect.value}`);
    if (effect.type === "status") labels.push(`${statusInfo[effect.status]?.label ?? effect.status} ${effect.stacks}`);
    if (effect.type === "thunderMark") labels.push(`雷痕 ${effect.stacks ?? effect.value}`);
    if (effect.type === "amplifyDebuffs") labels.push(`状态 +${effect.value}`);
    if (effect.type === "bleedSiphon") labels.push(`汲血 /${effect.ratio ?? 3}`);
    if (effect.type === "shellReflect") labels.push(`反震 ${Math.round((effect.ratio ?? 0.5) * 100)}%`);
    if (effect.type === "recoverDiscard") labels.push(effect.excludeStyles?.includes("control") ? `回收非控 ${effect.value}` : `回收 ${effect.value}`);
    if (effect.type === "loseHp") labels.push(`失血 ${effect.value}`);
  }

  return labels;
}

function cardFunctionLabel(definition) {
  const labels = ["格挡", "攻击", "状态", "运转", "回复", "其他"];
  return labels[cardFunctionRank(definition)] ?? "其他";
}

function renderIntentButton(enemy) {
  const node = el("button", "intent", [
    intentIcon(enemy),
    el("span", "", intentButtonText(enemy)),
  ].filter(Boolean));
  node.type = "button";
  node.addEventListener("click", () => showDetail(detailForIntent(enemy)));
  return node;
}

function intentIcon(enemy) {
  const preview = previewEnemyIntent(state.run, enemy);
  const type = preview?.type ?? enemy.intent?.type;
  if (type === "attack") return uiIcon("intent-attack.svg", "attack", "uiimg-intent-icon");
  if (type === "block") return uiIcon("intent-block.svg", "block", "uiimg-intent-icon");
  return statusIcon(enemy.intent?.status, "uiimg-intent-icon");
}

function intentButtonText(enemy) {
  const stun = statusValue(enemy, "stun");
  if (stun > 0) {
    return "眩晕空过";
  }

  const chaos = statusValue(enemy, "chaos");
  if (chaos > 0) {
    const hasAlly = state.run?.combat?.enemies.some((item) => item.uid !== enemy.uid && item.hp > 0);
    return enemy.intent.type === "attack" && hasAlly ? "离间转火" : "离间空过";
  }

  const bind = statusValue(enemy, "bind");
  if (bind > 0) {
    return enemy.intent.type === "block" ? "禁锢格挡" : "禁锢空过";
  }

  const preview = previewEnemyIntent(state.run, enemy);
  if (preview?.type === "attack") {
    const f = preview.followup;
    const after = f ? f.type === "block" ? ` · 格挡 ${f.value}` : ` · ${statusInfo[f.status]?.label ?? f.status} ${f.stacks}` : "";
    return `${intentName(enemy.intent.text, "攻击")} ${preview.expectedDamage}${after}`;
  }

  if (preview?.type === "block") {
    return `${intentName(enemy.intent.text, "格挡")} ${preview.value}`;
  }

  if (preview?.type === "status") {
    return `${intentName(enemy.intent.text, statusInfo[enemy.intent.status]?.label ?? "施法")} ${preview.stacks}`;
  }

  return enemy.intent.text;
}

function intentName(text, fallback) {
  return (typeof text==='string'?text:fallback).replace(/\s*\d+\s*$/, "").trim() || fallback;
}

function statusValue(fighter, statusId) {
  return fighter.statuses.find((status) => status.id === statusId)?.stacks ?? 0;
}

function renderDetailPanel(info) {
  if (info.type === "combatRules") {
    return createFormationDialog({formation:{name:info.title,summary:info.main,detailLines:info.lines},onClose:()=>{
      detailInfo=null;render();requestAnimationFrame(()=>[...document.querySelectorAll('[data-rules-opener]')].find(n=>n.getClientRects().length)?.focus({preventScroll:true}));
    }});
  }
  if (info.type === "combatStatuses") {
    const actor = info.ownerKey === "player" ? state.run : state.run?.combat?.enemies.find(e => e.uid === info.ownerKey);
    return createStatusDialog({ ...info, statuses: actor?.statuses ?? [], run: state.run, onClose: closeCombatStatusDetail });
  }
  // V3.0: tmFormation detail
  if (info.type === "tmFormation") {
    return createFormationDialog({ formation: info.formation, onClose: () => {
      detailInfo = null; render();
      requestAnimationFrame(() => [...document.querySelectorAll('.mobile-formation-button,.tm-formation-panel button')].find(n => n.getClientRects().length)?.focus({ preventScroll: true }));
    }});
  }
  return el("aside", "detail-panel", [
    el("div", "detail-head", [
      el("div", "", [el("span", "muted", info.type), el("h2", "", info.title)]),
      button("关闭", "ghost small", () => {
        detailInfo = null;
        render();
      }),
    ]),
    el("p", "detail-main", info.main),
    el("ul", "detail-list", info.lines.map((line) => el("li", "", line))),
  ]);
}

function showDetail(info) {
  detailInfo = detailInfo?.key && detailInfo.key === info.key ? null : info;
  render();
}

function openDetail(info) {
  detailInfo = info;
  render();
}

async function handleCloudAction(action) {
  if (cloudBusy) return;

  const config = readCloudForm();
  cloudBusy = true;
  cloudMessage = "云存档处理中...";
  render();

  try {
    if (action === "connect") {
      const connected = await connectCloud(config);
      cloudMessage = `已连接 ${connected.userLogin} / ${connected.playerId}`;
    }

    if (action === "upload") {
      const savedConfig = saveCloudConfig(config);
      const result = await uploadCloudSave(state, savedConfig);
      cloudMessage = `已上传 ${savedConfig.playerId}，版本 ${result.appVersion}`;
    }

    if (action === "download") {
      const savedConfig = saveCloudConfig(config);
      const cloudState = await downloadCloudSave(savedConfig);
      if (!cloudState) {
        cloudMessage = `云端没有 ${savedConfig.playerId} 的存档`;
      } else if (window.confirm("读取云端存档会覆盖当前本地存档，继续吗？")) {
        game.replaceState(decodeSave(JSON.stringify(cloudState)), { source: "cloudSave" });
        cloudMessage = `已读取 ${savedConfig.playerId} 的云端存档`;
      } else {
        cloudMessage = "已取消读取。";
      }
    }
  } catch (error) {
    cloudMessage = error.message || "云存档失败";
  } finally {
    cloudBusy = false;
    render();
  }
}

function readCloudForm() {
  const current = loadCloudConfig();
  const token = document.querySelector("#cloud-token")?.value.trim() || current.token || "";
  const playerId = document.querySelector("#cloud-player")?.value.trim() || current.playerId || "";
  const autoSync = Boolean(document.querySelector("#cloud-auto")?.checked);
  return { ...current, token, playerId, autoSync };
}

function scheduleCloudSync() {
  const config = loadCloudConfig();
  if (!config.autoSync || !config.token || !config.playerId) return;

  window.clearTimeout(cloudTimer);
  cloudTimer = window.setTimeout(async () => {
    try {
      const result = await uploadCloudSave(state, config);
      cloudMessage = `已自动上传 ${config.playerId}，版本 ${result.appVersion}`;
    } catch (error) {
      cloudMessage = error.message || "自动上传失败";
    }
  }, 900);
}

function detailForStatus(status) {
  return describeStatus(status, state.run);
}

function detailForIntent(enemy) {
  const intent = enemy.intent;
  const cadence = bossBlockCadenceApplies(state.run, enemy) && intent.type === 'block' ? ['本次格挡照常结算。该首领下次不会再选格挡；攻击或施法仍会先显示意图，控制照常生效。'] : [];
  const stun = statusValue(enemy, "stun");
  if (stun > 0) {
    return {
      key: `intent:${enemy.uid}:stun:${stun}:${intent.text}`,
      type: "敌人意图",
      title: "眩晕空过",
      main: `${enemy.name} 当前被眩晕压制，本次不会执行原意图。`,
      lines: [
        `眩晕层数：${stun}`,
        "它不会攻击、格挡或施加状态，会直接空过这一回合。",
        "结算后眩晕减少 1 层。",
      ],
    };
  }

  const chaos = statusValue(enemy, "chaos");
  if (chaos > 0) {
    const hasAlly = state.run?.combat?.enemies.some((item) => item.uid !== enemy.uid && item.hp > 0);
    const willTurn = intent.type === "attack" && hasAlly;
    return {
      key: `intent:${enemy.uid}:chaos:${chaos}:${intent.text}`,
      type: "敌人意图",
      title: willTurn ? "离间转火" : "离间空过",
      main: `${enemy.name} 当前受到离间影响，本次不会正常执行原意图。`,
      lines: [
        `离间层数：${chaos}`,
        willTurn ? "它会优先攻击同伴，而不是攻击你。" : "它不会攻击、格挡或施加状态，会直接空过这一回合。",
        "结算后离间减少 1 层；如果有凝滞，则消耗凝滞并保留离间。",
      ],
    };
  }

  const bind = statusValue(enemy, "bind");
  if (bind > 0) {
    const willBlock = intent.type === "block";
    return {
      key: `intent:${enemy.uid}:bind:${bind}:${intent.text}`,
      type: "敌人意图",
      title: willBlock ? "禁锢格挡" : "禁锢空过",
      main: `${enemy.name} 当前受到禁锢影响，本次行动会先检查是否为攻击或施法。`,
      lines: [
        `禁锢层数：${bind}`,
        willBlock ? "它本次原本要格挡，所以仍会获得格挡，但禁锢减少 1 层。" : "它本次原本要攻击或施法，会直接空过，不会伤害你或施加状态。",
        ...cadence,
        "离间、禁锢、眩晕至少两种合计达到6层，或单种达到8层时，触发心防崩裂，清空格挡并获得脆化。",
      ],
    };
  }

  if (intent.type === "attack") {
    const preview = previewEnemyIntent(state.run, enemy);
    return {
      key: `intent:${enemy.uid}:${intent.type}:${intent.text}`,
      type: "敌人意图",
      title: intentButtonText(enemy),
      main: `${enemy.name} 下次行动会攻击。`,
      lines: [
        `基础伤害：${preview?.base ?? intent.value}`,
        `难度/ Boss 加成：${preview?.bonus ?? 0}`,
        `毒瘴虚弱：-${preview?.poisonWeakness ?? 0}`,
        `你身上的诅咒加成：${preview?.curse ?? 0}`,
        ...(preview?.pressure?[`首领压迫：+${preview.pressure}（仅攻击你时，已计入预告；离间转攻不享有此项加伤）`]:[]),
        ...(preview?.precedingCurse ? [`前序敌人施咒加成：${preview.precedingCurse}（击杀或控制施咒者可取消）`] : []),
        ...(preview?.followup ? [preview.followup.type === "block" ? `攻击后获得 ${preview.followup.value} 点格挡。` : `攻击后对你施加 ${preview.followup.stacks} 层${statusInfo[preview.followup.status]?.label ?? preview.followup.status}。`, "整套连招可被控制阻止；离间转火时不触发后续护身或施咒。"] : []),
        `预计未被护体和格挡抵消前伤害：${preview?.expectedDamage ?? intent.value}`,
        "伤害会先被你的护体和格挡抵消。",
      ],
    };
  }

  if (intent.type === "block") {
    const preview = previewEnemyIntent(state.run, enemy);
    return {
      key: `intent:${enemy.uid}:${intent.type}:${intent.text}`,
      type: "敌人意图",
      title: intentButtonText(enemy),
      main: `${enemy.name} 下次行动会获得格挡。`,
      lines: [
        `基础格挡：${preview?.base ?? intent.value}`,
        `难度加成：${preview?.bonus ?? 0}`,
        `实际获得格挡：${preview?.value ?? intent.value}`,
        "格挡会显示在敌人血条下面，先抵消你造成的伤害。",
        ...cadence,
      ],
    };
  }

  const statusStacks = previewEnemyIntent(state.run, enemy)?.stacks ?? intent.stacks ?? 1;
  return {
    key: `intent:${enemy.uid}:${intent.type}:${intent.text}`,
    type: "敌人意图",
    title: intentButtonText(enemy),
    main: `${enemy.name} 下次行动会施加状态。`,
    lines: [
      `施加 ${statusStacks} 层${statusInfo[intent.status]?.label ?? intent.status}（已计入难度修正）。`,
      statusPresentation({ id: intent.status, stacks: statusStacks }, state.run, "player").explanation,
    ],
  };
}

function renderCodex() {
  const rows = Object.entries(statusInfo).map(([id, info]) => {
    const p = statusPresentation({ id, stacks: 1 }, state.run);
    return el("li", "", [el("strong", "", info.label), el("span", "", `${p.timing}。${p.explanation}`)]);
  });
  return el("details", "codex", [el("summary", "", `状态速览 · ${rows.length} 种状态`), el("ul", "", rows)]);
}

function renderRunSummary(run) {
  const maxFloor = run.trueMartial ? TRUE_MARTIAL_MAX_FLOOR : MAX_FLOOR;
  return el("div", "summary", [
    stat("层数", `${Math.min(run.floor, maxFloor)}/${maxFloor}`),
    stat("生命", `${run.hp}/${run.maxHp}`),
    stat("牌组", run.deck.length),
    stat("遗物", run.relics.length),
  ]);
}

function statWithIcon(label, value, iconFile, className = "") {
  const text = (value != null) ? String(value) : "--";
  return el("div", `stat uiimg-stat ${className}`, [
    uiIcon(iconFile, label, "uiimg-stat-icon"),
    el("span", "", label),
    el("strong", "", text),
  ]);
}

function stat(label, value, onClick = null) {
  const text = (value != null) ? String(value) : "--";
  if (!onClick) {
    return el("div", "stat", [el("span", "", label), el("strong", "", text)]);
  }

  const node = el("button", "stat stat-action", [el("span", "", label), el("strong", "", text)]);
  node.type = "button";
  node.onclick = onClick;
  return node;
}

function input(id, type, value, placeholder) {
  const node = document.createElement("input");
  node.id = id;
  node.type = type;
  node.value = value;
  node.placeholder = placeholder;
  return node;
}

function checkbox(id, checked) {
  const node = document.createElement("input");
  node.id = id;
  node.type = "checkbox";
  node.checked = checked;
  return node;
}

function field(label, control) {
  return el("label", "cloud-field", [el("span", "", label), control]);
}

function labelWrap(id, label, control) {
  const node = el("label", "cloud-check", [control, el("span", "", label)]);
  node.htmlFor = id;
  return node;
}

function meter(percent, text, className = "") {
  const outer = el("div", `meter ${className}`);
  outer.append(el("span", "meter-fill"));
  outer.querySelector(".meter-fill").style.width = `${percent}%`;
  outer.append(el("em", "", text));
  return outer;
}

function button(text, className, onClick) {
  const node = el("button", className);
  node.type = "button";
  node.textContent = text;
  node.addEventListener("click", onClick);
  return node;
}

function image(src, alt) {
  const node = document.createElement("img");
  node.src = assetUrl(src);
  node.alt = alt;
  // Decorative/shared UI images leave their surrounding text intact on failure.
  // Card and enemy renderers install explicit named failure states of their own.
  node.onerror = () => { node.hidden = true; };
  return node;
}

function el(tag, className = "", children = []) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }

  if (typeof children === "string") {
    node.textContent = children;
    return node;
  }

  // Normalize: single node / null → array
  if (children == null) children = [];
  if (!Array.isArray(children)) children = [children];

  for (const child of children) {
    // V3.13M-R1-HARNESS-UI: prevent literal null/undefined in DOM
    // node.append(null) renders the string "null" in browsers
    if (child != null) node.append(child);
  }

  return node;
}

// UI1: close player status popover on ESC or outside click
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && detailInfo?.type === "combatStatuses") { closeCombatStatusDetail(); return; }
});
document.addEventListener("click", (e) => {
  if (detailInfo?.type === "combatStatuses" && window.innerWidth > 700 && !e.target.closest(".combat-status-layer") && !e.target.closest("[data-status-opener]")) {
    closeCombatStatusDetail(); return;
  }
});

// UI1 harness: deterministic browser API for status panel testing (only active with ?harness=1)
if (new URLSearchParams(window.location.search).get("harness") === "1") {
  const editHarnessSnapshot = edit => {
    const draft = structuredClone(game.getState()); edit(draft);
    game.replaceState(draft, { source: "harnessSetup", save: false });
  };
  window.__dsgHarness = {
    ready() {
      return { ok: true, harness: true };
    },
    getReplay() { return game.getReplay(); },
    getImpactFeedback() { return impactFeedback.snapshot(); },
    getFullState() { return structuredClone(game.getState()); },
    getPhase() {
      return state.phase;
    },
    getSnapshot() {
      return {
        phase: state.phase,
        difficulty: state.run?.difficulty ?? null,
        floor: state.run?.floor ?? null,
        hasRun: Boolean(state.run),
        statusCount: (state.run?.statuses || []).filter(s => s.stacks > 0).length,
        statuses: (state.run?.statuses || []).filter(s => s.stacks > 0).map(s => ({ id: s.id, stacks: s.stacks })),
        handCount: state.run?.combat?.hand?.length ?? 0,
        enemyCount: (state.run?.combat?.enemies || []).filter(e => e.hp > 0).length,
      };
    },
    startNormalRun() {
      dispatch({ type: "startRun" });
      return { ok: true, phase: state.phase };
    },
    enterFirstCombat() {
      if (state.phase !== "route") return { ok: false, reason: "not-route", phase: state.phase };
      const nodes = state.run?.nodeChoices || [];
      if (nodes.length === 0) return { ok: false, reason: "no-nodes" };
      const node = nodes.find(n => n.type === "main") || nodes[0];
      dispatch({ type: "chooseNode", nodeId: node.id });
      if (state.phase !== "combat") return { ok: false, reason: "not-combat-after-choose", phase: state.phase };
      return { ok: true, phase: "combat" };
    },
    setPlayerStatuses(statuses) {
      if (!state.run) return { ok: false, reason: "no-run" };
      if (state.phase !== "combat") return { ok: false, reason: "not-combat", phase: state.phase };
      const entries = Array.isArray(statuses)
        ? statuses
        : Object.entries(statuses).map(([id, stacks]) => ({ id, stacks }));
      editHarnessSnapshot(draft => { draft.run.statuses = entries.map(s => ({ id: s.id, stacks: s.stacks })); });
      render();
      const active = state.run.statuses.filter(s => s.stacks > 0);
      return { ok: true, phase: "combat", statusCount: active.length, statuses: Object.fromEntries(active.map(s => [s.id, s.stacks])) };
    },
    openStatusPopover() {
      if (!state.run) return { ok: false, reason: "no-run" };
      detailInfo = { type: "combatStatuses", ownerKey: "player", ownerName: "我方", selectedId: null };
      render();
      return { ok: true };
    },
    closeStatusPopover() {
      detailInfo = null;
      render();
      return { ok: true };
    },
    // UI2: additional harness methods
    startTrueMartialRun(style = "physical") {
      // Must enter martialSelect phase first for reducer guard
      if (state.phase !== "martialSelect") {
        dispatch({ type: "martialSelect" });
      }
      dispatch({ type: "startTrueMartial", style });
      // If TM not unlocked yet, unlock it in meta for harness testing
      if (state.phase !== "route") {
        // Unlock TM for harness testing
        if (!isTrueMartialUnlocked(state.meta)) {
          editHarnessSnapshot(draft => {
          draft.meta.collectedRelics = draft.meta.collectedRelics || [];
          // Add all required relics
          const allRelics = Object.keys(relics).filter(id => {
            const r = relics[id];
            return r.implemented !== false && r.trueMartialOnly !== true && !r.text?.includes("真武专属");
          });
          for (const id of allRelics) {
            if (!draft.meta.collectedRelics.includes(id)) draft.meta.collectedRelics.push(id);
          }
          // Set myth mastery
          draft.meta.mythMastery = draft.meta.mythMastery || {};
          const factions = Object.keys(MYTH_FACTIONS); // Array, use MYTH_MASTERY_MAX target
          for (const f of MYTH_FACTIONS) {
            draft.meta.mythMastery[f] = 3;
          }
          });
          dispatch({ type: "martialSelect" });
          dispatch({ type: "startTrueMartial", style });
        }
      }
      return { ok: true, phase: state.phase };
    },
    inspectCardByName(name) {
      // Search cards by name and return effective data for current mode
      const entry = Object.entries(cards).find(([, c]) => c.name === name);
      if (!entry) return null;
      const [, card] = entry;
      const effective = effectiveCardData(card);
      return {
        id: card.id,
        name: card.name,
        cost: effective.cost,
        text: effective.text,
        effects: (effective.effects || []).map(e => ({ type: e.type, status: e.status, stacks: e.stacks, value: e.value, target: e.target })),
        rarity: card.rarity,
        style: card.style,
        grade: card.grade,
        mythTags: card.mythTags,
      };
    },
    // ======== Harness-Only: Test Setup & State Reading APIs ========
    getCombatState() {
      const combat = state.run?.combat;
      if (!combat) return { ok: false, phase: state.phase, reason: 'not-in-combat' };
      return {
        ok: true,
        phase: state.phase,
        playerHp: state.run.hp,
        playerMaxHp: state.run.maxHp,
        playerBlock: combat.block ?? 0,
        playerEnergy: state.run.energy,
        playerStatuses: (state.run.statuses || []).filter(s => s.stacks > 0).map(s => ({ id: s.id, stacks: s.stacks })),
        enemies: combat.enemies.map(e => ({
          uid: e.uid, name: e.name,
          hp: e.hp, maxHp: e.maxHp, block: e.block ?? 0,
          statuses: (e.statuses || []).filter(s => s.stacks > 0).map(s => ({ id: s.id, stacks: s.stacks })),
        })),
        hand: (combat.hand || []).map(ci => ({
          uid: ci.uid,
          cardId: ci.cardId,
          name: (cards[ci.cardId] || {}).name || ci.cardId,
        })),
        aliveEnemyCount: combat.enemies.filter(e => e.hp > 0).length,
        totalEnemyCount: combat.enemies.length,
        totalEnemyHp: combat.enemies.reduce((s, e) => s + Math.max(0, e.hp), 0),
      };
    },
    // Set hand contents for testing (test prep only)
    setTestHand(cardIds) {
      if (!state.run?.combat) return { ok: false, reason: 'not-in-combat' };
      editHarnessSnapshot(draft => { draft.run.combat.hand = cardIds.map((cardId, i) => ({ uid: 'harness-hand-' + i, cardId })); });
      render();
      return { ok: true, count: cardIds.length };
    },
    // Set enemy HP for test prep (cannot kill, only reduce to testable level)
    setEnemyHp(index, hp) {
      const enemies = state.run?.combat?.enemies;
      if (!enemies || !enemies[index]) return { ok: false, reason: 'no-such-enemy' };
      const clamped = Math.max(1, Math.min(hp, enemies[index].maxHp));
      editHarnessSnapshot(draft => { draft.run.combat.enemies[index].hp = clamped; });
      render();
      return { ok: true, index, hp: clamped, maxHp: enemies[index].maxHp };
    },
    // Find card UIDs in hand by cardId or name
    findCardsInHand(filter) {
      const hand = state.run?.combat?.hand || [];
      if (typeof filter === 'string') {
        return hand.filter(ci => ci.cardId === filter || (cards[ci.cardId] || {}).name === filter).map(ci => ci.uid);
      }
      return [];
    },
    // Play card by UID (real dispatch through reducer)
    playCardByUid(uid) {
      const combat = state.run?.combat;
      if (!combat) return { ok: false, reason: 'not-in-combat' };
      const ci = combat.hand.find(c => c.uid === uid);
      if (!ci) return { ok: false, reason: 'card-not-in-hand' };
      // Target: first alive enemy, or null for non-targeting cards
      const targetUid = combat.enemies.find(e => e.hp > 0)?.uid ?? null;
      dispatch({ type: 'playCard', cardUid: uid, targetUid });
      return { ok: true, phase: state.phase, cardId: ci.cardId };
    },
    // Set energy for test prep
    setEnergy(n) {
      if (!state.run) return { ok: false, reason: 'no-run' };
      editHarnessSnapshot(draft => { draft.run.energy = Math.max(0, n); });
      render();
      return { ok: true, energy: state.run.energy };
    },
    // Get page body diagnostics (for white-screen check)
    getBodyDiagnostics() {
      const body = document.body;
      const appRoot = document.querySelector('#app');
      return {
        bodyExists: !!body,
        appRootExists: !!appRoot,
        bodyTextLength: (body?.innerText || '').trim().length,
        appRootChildCount: appRoot?.childElementCount ?? 0,
        hasShell: !!document.querySelector('.shell'),
        hasCombatLayout: !!document.querySelector('.combat-layout'),
      };
    },
  };
}

render();

