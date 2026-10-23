import {decodeSave} from '../core/save-codec.js';
import {replayCommands} from '../core/replay.js';
export const MAX_LOCAL_BACKUP_BYTES = 2 * 1024 * 1024;
export async function readLocalBackupFile(file) {
  if (!file || typeof file.text !== 'function') throw new Error('请选择存档文件。');
  if (!Number.isFinite(file.size) || file.size < 1 || file.size > MAX_LOCAL_BACKUP_BYTES) throw new Error('存档文件需小于 2 MB，且不能为空。');
  const raw = await file.text();
  if (new TextEncoder().encode(raw).length > MAX_LOCAL_BACKUP_BYTES) throw new Error('存档文件过大。');
  try {
    const parsed=JSON.parse(raw);
    if(parsed?.format==='xuanlu-command-replay')return {state:replayCommands(parsed),replay:parsed};
    return {state:decodeSave(raw),replay:null};
  }
  catch (error) {
    if (error instanceof SyntaxError) throw new Error('文件格式损坏，请选择有效的玄箓行存档。');
    throw error;
  }
}

export async function readLocalBackup(file) {
  return (await readLocalBackupFile(file)).state;
}
