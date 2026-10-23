import { executeGameCommand } from './reducer.js';
import { assertSaveState } from './save-validation.js';
import { CURRENT_RULES_VERSION, LEGACY_RULES_VERSION, SUPPORTED_RULES_VERSIONS } from './difficulties.js';
export const COMMAND_VERSION=2;

export function canonicalState(value){
  const order=v=>Array.isArray(v)?v.map(order):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>[k,order(v[k])])):v;
  return JSON.stringify(order(value));
}
export function stateFingerprint(state){
  // A deterministic divergence checksum, not a security signature.
  const text=canonicalState(state);let hash=2166136261;
  for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,16777619);}
  return `fnv1a32:${(hash>>>0).toString(16).padStart(8,'0')}:${text.length}`;
}
export function createReplay(initialState,source='session'){
  return {format:'xuanlu-command-replay',commandVersion:COMMAND_VERSION,startRulesVersion:CURRENT_RULES_VERSION,source,initialState:structuredClone(initialState),initialFingerprint:stateFingerprint(initialState),entries:[]};
}
export function appendReplay(replay,result){
  replay.entries.push({action:structuredClone(result.action),accepted:result.accepted,rejection:result.rejection,after:stateFingerprint(result.state)});
}
export function replayCommands(replay){
  if(replay?.format!=='xuanlu-command-replay'||![1,COMMAND_VERSION].includes(replay.commandVersion))throw new Error('Unsupported replay command version or missing initial state');
  if(!Array.isArray(replay.entries)||replay.entries.length>100000)throw new Error('Invalid replay action list');
  const startRulesVersion=replay.commandVersion===1?LEGACY_RULES_VERSION:replay.startRulesVersion;
  if(!SUPPORTED_RULES_VERSIONS.includes(startRulesVersion))throw new Error('Unsupported replay rules version');
  let state=structuredClone(replay.initialState);assertSaveState(state);
  if(stateFingerprint(state)!==replay.initialFingerprint)throw new Error('Replay initial state mismatch');
  for(const [index,entry] of replay.entries.entries()){
    const result=executeGameCommand(state,entry.action,{startRulesVersion});
    if(result.accepted!==entry.accepted||result.rejection!==entry.rejection||stateFingerprint(result.state)!==entry.after)throw new Error(`Replay diverged at action ${index+1} (${entry.action?.type})`);
    state=result.state;
  }
  return state;
}
