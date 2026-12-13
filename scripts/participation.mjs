import {readFile} from 'node:fs/promises';
import {publicSnapshot,validateSettings} from '../shared/community.mjs';

export async function readCommunity(catalog){
  const read=async path=>JSON.parse(await readFile(path,'utf8'));
  return {
    ...publicSnapshot(catalog,await read('participacao/publico.json')),
    settings:validateSettings(await read('portal.json')),
  };
}
