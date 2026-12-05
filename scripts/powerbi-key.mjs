#!/usr/bin/env node
// Vygeneruje klíč pro napojení statistik na Power BI pro jednu nemocnici.
// Nic nezapisuje do databáze ani do Vercelu — vypíše klíč (předat správci
// Power BI) a položku pro proměnnou prostředí POWERBI_STATISTICS_KEYS.
//
// Použití: node scripts/powerbi-key.mjs <hospitalId>
import { createHash, randomBytes } from 'node:crypto';

const hospitalId = process.argv[2]?.trim();
if (!hospitalId || /[,;:\s]/.test(hospitalId)) {
  console.error('Použití: node scripts/powerbi-key.mjs <hospitalId>  (ID bez čárky, středníku, dvojtečky a mezer)');
  process.exit(1);
}

const key = `orpbi_${randomBytes(32).toString('base64url')}`;
const hash = createHash('sha256').update(key, 'utf8').digest('hex');

console.log(`Klíč pro Power BI (zobrazí se jen teď, uložte ho bezpečně):\n  ${key}\n`);
console.log('Položka do POWERBI_STATISTICS_KEYS (více položek oddělte čárkou):');
console.log(`  ${hospitalId}:${hash}\n`);
console.log('Zneplatnění: odeberte tuto položku z proměnné prostředí a znovu nasaďte.');
