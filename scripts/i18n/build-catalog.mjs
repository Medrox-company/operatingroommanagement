import fs from 'node:fs';
const raw=JSON.parse(fs.readFileSync(process.argv[2]??'lib/i18n/catalog.json','utf8'));
const reviewedRows=fs.readFileSync('scripts/i18n/overrides.tsv','utf8').trim().split('\n').map(line=>line.split('\t'));
const reviewed=new Map(reviewedRows.map(([s,...v])=>[s.toLocaleLowerCase('cs'),v]));
const exact={OSA:['LINE','ACHSE'],PACIENTA:['FLOW','FLUSS'],TOK:['PATIENT','PATIENTEN'],NE:['SUN','SO'],EN:['EN','EN'],DE:['DE','DE'],CS:['CS','CS'],EMERGENCY:['EMERGENCY','EMERGENCY']};
const upper=text=>text.toLocaleUpperCase();
const lower=text=>text.toLocaleLowerCase();
const dict={};
for(const [source,values] of Object.entries(raw)){
 let next=[...values];const manual=reviewed.get(lower(source));
 if(manual)next=manual.map(v=>source===upper(source)?upper(v):v);
 else next=next.map((v,i)=>{
  if(!source.includes('©'))v=v.replaceAll('©','–');v=v.replaceAll('♪','').trim();
  if(/sál/i.test(source))v=i===0?v.replace(/\bhalls?\b/gi,m=>m.toLowerCase()==='halls'?'operating rooms':'operating room'):v.replace(/\bHallen?\b/g,m=>m==='Hallen'?'OP-Säle':'OP-Saal').replace(/\bZimmer\b/g,'OP-Saal');
  if(/výkon/i.test(source)&&!/výkonnost/i.test(source))v=i===0?v.replace(/\bpower\b|\bperformance\b|\boutputs?\b/gi,'procedure'):v.replace(/Leistungsphase/g,'Eingriffsphase').replace(/Leistung/g,'Eingriff').replace(/Ausgänge/g,'Eingriffe');
  if(/obor/i.test(source))v=i===0?v.replace(/\bfields\b/gi,'specialties').replace(/\bfield\b/gi,'specialty'):v.replace(/\bFeldern\b/g,'Fachbereichen').replace(/\bFelder\b/g,'Fachbereiche').replace(/\bFeld\b/g,'Fachbereich');
  if(/asanac|asanač/i.test(source))v=i===0?v.replace(/rendering|Assanation|disposal/gi,'deep cleaning'):v.replace(/Rendering|Wiedergabe|Beseitigung|Assanation/g,'Grundreinigung');
  return v;
 });
 if(/^(?:Bc\.|MUDr\.|Dr\.|Mgr\.|Ing\.|doc\.|prof\.)\s/.test(source)||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(source)||/^https?:\/\//.test(source)||/^(?:iOS|Android|OperatingRoom|Medrox|ARO|COS|KNL|PCHO|CSV|PDF|JSON|API|TV|ID|PIN|PWA|AM|PM|Google|Safari|Chrome|Windows|macOS)$/.test(source))next=[source,source];
 next=next.map(v=>{
  v=(v||source).replace(/\{\\pos\s*\([^)]*\)\s*\}?/g,'–');
  for(const m of source.matchAll(/\{\d+\}/g)){
   const token=m[0];const before=/\s/.test(source[m.index-1]??'');const after=/\s/.test(source[m.index+token.length]??'');
   const at=v.indexOf(token);if(at<0)continue;
   if(after&&at+token.length<v.length&&!/\s/.test(v[at+token.length]))v=v.slice(0,at+token.length)+' '+v.slice(at+token.length);
   if(before&&at>0&&!/\s/.test(v[at-1]))v=v.slice(0,at)+' '+v.slice(at);
  }
  return v;
 });
 dict[source]=next;
}
for(const [s,values] of reviewed){for(const source of [s,s[0].toLocaleUpperCase()+s.slice(1),upper(s)]){if(!dict[source])dict[source]=values.map(v=>source===upper(source)?upper(v):v);}}
for(const [source,...values] of reviewedRows)if(!dict[source])dict[source]=values;
Object.assign(dict,exact);
const placeholders=s=>[...s.matchAll(/\{\d+\}/g)].map(m=>m[0]).sort().join('|');
for(const [s,v] of Object.entries(dict)){if(v.length!==2||v.some(t=>!t.trim()||placeholders(s)!==placeholders(t)))throw new Error('Invalid translation: '+s);}
fs.writeFileSync('lib/i18n/catalog.json',JSON.stringify(Object.fromEntries(Object.entries(dict).sort((a,b)=>a[0].localeCompare(b[0],'cs'))),null,2)+'\n');
console.log(Object.keys(dict).length+' translated messages');
