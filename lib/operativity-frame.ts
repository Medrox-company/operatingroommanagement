
import { plannerLanguageInstaller } from './i18n/frame';
export const OPERATIVITY_FRAME_PROTOCOL = 'medrox-planning:v1';

const FRAME_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; media-src 'none'";

function replaceRequired(source: string, before: string, after: string): string {
  if (!source.includes(before)) throw new Error('Zdroj plánovače neodpovídá ověřené verzi.');
  return source.replace(before, after);
}

/** Adapt the reviewed, offline upstream snapshot for an opaque-origin sandbox.
 * The host owns authentication and persistent storage; this frame has neither.
 */
export function buildOperativityFrame(sourceHtml: string, options: { threeRuntime?: string; terrainDataURI?: string; dialogTheme?: string } = {}): string {
  const threeRuntime = options.threeRuntime ?? '';
  if (threeRuntime.length > 4_000_000 || /<\/script\b/i.test(threeRuntime)) throw new Error('Neplatná místní 3D knihovna.');
  const terrainDataURI = options.terrainDataURI ?? '';
  if (terrainDataURI && (terrainDataURI.length > 2_000_000 || !/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(terrainDataURI))) throw new Error('Neplatná textura prostředí.');
  const dialogTheme = options.dialogTheme ?? '';
  if (dialogTheme.length > 32_000 || /<\s*\/\s*style\b/i.test(dialogTheme)) throw new Error('Neplatný styl dialogů.');
  const start = sourceHtml.indexOf('<script>');
  const end = sourceHtml.lastIndexOf('</script>');
  if (start < 0 || end <= start) throw new Error('Chybí skript plánovače.');
  let script = sourceHtml.slice(start + '<script>'.length, end);
  // The overview starts directly with the weekly schedule.
  script = replaceRequired(script, "  <div class=\"kpis k4\">\n    ${kpi('Sály v provozu',run,`z ${tot}`,isT?'dnes':`${DOW_L[isoDow(fd)]} ${fmt(fd)}`,'var(--dot)')}\n    ${kpi('Plánované hodiny',fmtN(hrs),'h',`${ca} ${plural(ca,'půlblok','půlbloky','půlbloků')} v CA · ${la} v LA`,'#86A0C2')}\n    ${kpi('Volné sestry',fN+fS,'',`anesteziologické ${fN} · sálové ${fS}`,'#CF95A6')}\n    ${kpi('Upozornění',iss.length,'',`od dnešního dne v roce ${S.year}`,iss.length?'var(--bad)':'var(--ok)')}\n  </div>\n", '');
  // Removed module: exclude it from source navigation/search and old saved views.
  script = replaceRequired(script, "['mine','Pohled oboru','user'],", '');
  script = replaceRequired(script, "if(S.role==='spec'&&SPEC_HIDE.has(S.view))S.view='mine';", "if(S.role==='spec'&&SPEC_HIDE.has(S.view))S.view='mine';if(S.view==='mine')S.view=navList()[0]?.[1]?.[0]?.[0]||'home';");
  script = replaceRequired(script, "    ${L.length?`<div class=\"list\">${list}</div>${L.length>lim?`<button class=\"btn\" data-act=\"frMore\" style=\"margin-top:12px\">Zobrazit dalších ${Math.min(160,L.length-lim)}</button>`:''}`:empty('V tomto období nejsou podle výběru žádné volné kapacity.')}", '${medroxFreeCalendar(L,spec,from,o.weeks)}');
  // Keep upstream actions and handlers, but place shared tools beside the view title.
  script = replaceRequired(script, 'function topHTML(){', "function topHTML(){return '';}\nfunction compactToolsHTML(){");
  script = replaceRequired(script, '<div class="ph-r">${right||', '<div class="ph-r">${compactToolsHTML()}${right||');
  // Tisk je dostupný v záhlaví každé sekce, i tam, kde sekce nahrazuje pravou část vlastními prvky.
  script = replaceRequired(script, '<button class="btn sm prt" data-act="print" title="Vytisknout tuto sekci">${ico(\'printer\')}Tisk</button>', '');
  script = replaceRequired(script, '<button class="icon-btn thm" data-act="theme"',
    '<button class="btn sm prt" data-act="print" title="Vytisknout tuto sekci nebo ji uložit jako PDF">${ico(\'printer\')}<span>Tisk / PDF</span></button><button class="icon-btn thm" data-act="theme"');
  // Uvnitř rámce se tisk neodmítá: otevře se samostatná tisková stránka (stejně
  // jako tisk statistik), a když prohlížeč nové okno zablokuje, tiskne se přímo
  // z rámce původním tiskovým režimem plánovače.
  script = replaceRequired(script, 'if(window.self===window.top){if(inner==null){window.print();return;}', 'if(medroxOpenPrint(title,inner))return;{if(inner==null){window.print();return;}');
  script = replaceRequired(script, '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600&display=swap">', '');
  script = replaceRequired(script, '@media print{.prt-bar{display:none!important}body{padding:0}}',
    '.print-h span{margin-left:10px;color:#43525B}.prt-bar{margin-bottom:28px!important}.prt-bar small{display:block;margin-top:2px;font-size:12px;font-weight:400;opacity:.8}.prt-act{display:flex;gap:8px;flex:none}.prt-act button+button{background:transparent;color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.55)}\n@media print{.wt-card,.tl-card,.bc-card{break-inside:auto!important}.wt-card tr,.bc-card tr,.tl-r{break-inside:avoid}}\n@media print{.prt-bar{display:none!important}body{padding:0}}');
  script = replaceRequired(script, '<div class="prt-bar"><span>${esc(title)}</span><button onclick="print()">Tisknout</button></div>',
    '<div class="prt-bar"><span><b>${esc(title)}</b><small>A4 na šířku · pro PDF zvolte v dialogu tisku „Uložit jako PDF“</small></span><span class="prt-act"><button type="button" data-print-action="print">Tisk / Uložit PDF</button><button type="button" data-print-action="close">Zavřít</button></span></div>');
  script = replaceRequired(script, '<h2 id="pi-t">Náhled v Claude tisk neumožňuje</h2>', '<h2 id="pi-t">Tisk se nepodařilo otevřít</h2>');
  script = replaceRequired(script,
    '<ol class="info-list"><li>Otevřete soubor aplikace <b>rozpis-operativy.html</b> přímo v prohlížeči (Chrome, Edge, Safari).</li><li>Přejděte do sekce, kterou chcete tisknout, a nastavte filtry.</li><li>Klepněte na <b>Tisk</b> – vytiskne se aktuální sekce na A4 na šířku, ve světlých barvách a bez ovládacích prvků.</li></ol>',
    '<ol class="info-list"><li>Povolte v prohlížeči otevírání nových oken pro tuto aplikaci.</li><li>Klepněte znovu na <b>Tisk / PDF</b> – otevře se tisková stránka aktuální sekce na A4 na šířku, ve světlých barvách a bez ovládacích prvků.</li><li>V dialogu tisku zvolte tiskárnu, nebo <b>Uložit jako PDF</b>.</li></ol>');
  script = replaceRequired(script, '<p class="hint">Do tisku se propíše hlavička s nemocnicí, sekcí, obdobím, filtry a datem tisku. V ostré verzi aplikace bude tisk fungovat přímo.</p>',
    '<p class="hint">Do tisku se propíše hlavička s nemocnicí, sekcí, obdobím, filtry a datem tisku.</p>');
  // Hlavičky tisku a souhrny nesou skutečně přihlášenou nemocnici, ne ukázkovou KNL.
  script = replaceRequired(script, '<b>Rozpis operativy · Krajská nemocnice Liberec</b><span>${esc(t)}</span>', '<b>Rozpis operativy · ${esc(MEDROX_HOSPITAL)}</b><span>${esc(t)}</span>');
  script = replaceRequired(script, '<b>Rozpis operativy · Krajská nemocnice Liberec</b><span>Omezení operačních sálů</span>', '<b>Rozpis operativy · ${esc(MEDROX_HOSPITAL)}</b><span>Omezení operačních sálů</span>');
  script = replaceRequired(script, '<div><b>Operační program</b><span>Krajská nemocnice Liberec</span></div>', '<div><b>Operační program</b><span>${esc(MEDROX_HOSPITAL)}</span></div>');
  script = replaceRequired(script, "${S.view==='staff'||S.view==='timeline'?scope:'KNL'}", "${S.view==='staff'||S.view==='timeline'?scope:MEDROX_HOSPITAL_SHORT}");
  script = replaceRequired(script, "<small>Σ ${sites.length>1?'KNL':SITE[sites[0]].name}</small>", "<small>Σ ${sites.length>1?esc(MEDROX_HOSPITAL_SHORT):SITE[sites[0]].name}</small>");
  script = replaceRequired(script, '<tr class="tot"><th>Celkem KNL</th>', '<tr class="tot"><th>Celkem ${esc(MEDROX_HOSPITAL_SHORT)}</th>');
  script = replaceRequired(script, "if(sites.length>1)h+=block('Celkem KNL',", "if(sites.length>1)h+=block('Celkem '+esc(MEDROX_HOSPITAL_SHORT),");
  script = replaceRequired(script, "if(sites.length>1)h+=rows('Celkem KNL',", "if(sites.length>1)h+=rows('Celkem '+esc(MEDROX_HOSPITAL_SHORT),");
  script = replaceRequired(script, "${row('Nedostatek personálu','celá KNL',def)}", "${row('Nedostatek personálu','celé zařízení',def)}");
  script = replaceRequired(script, 'Kapacita celé KNL: ', 'Kapacita celého zařízení: ');
  const seedStart = script.indexOf('function seed(){');
  const stateStart = script.indexOf('\nlet D=null;');
  const seedEnd = script.lastIndexOf('\n}', stateStart);
  if (seedStart < 0 || stateStart < seedStart || seedEnd < seedStart) throw new Error('Chybí inicializace plánovače.');
  // No fixture reset or accidental fallback to the upstream hospital demo.
  script = script.slice(0, seedStart) + 'function seed(){return JSON.parse(JSON.stringify(host.data));}' + script.slice(seedEnd + 2);
  script = replaceRequired(script, 'const YEARS=[2026,2027];', 'const YEARS=host.years.slice();');
  script = replaceRequired(script,
    "const SITES=[{id:'LB',name:'Liberec',sub:'Centrální operační sály'},{id:'TU',name:'Turnov',sub:'Operační sály'},{id:'FR',name:'Frýdlant',sub:'Operační sály'}];",
    'const SITES=host.sites.map(site=>({...site}));');
  script = replaceRequired(script, "const S={view:'home',year:2027,zoom:'year',anchor:'2027-01-04'", "const S={view:'home',year:host.years[0],zoom:'year',anchor:host.years.includes(todayY)?today:host.years[0]+'-01-01'");
  script = replaceRequired(script, "tplSite:'all',theme:'light'", "tplSite:'all',theme:host.theme");
  script = replaceRequired(script, 'theme(t){S.theme=t.dataset.v;applyTheme();render();}', "theme(t){medroxSend({type:'appearance',theme:t.dataset.v});}");
  script = replaceRequired(script, "role:'coord',roleSpec:null", "role:host.canEdit?'coord':'mgmt',roleSpec:null");
  script = replaceRequired(script, "function isCoord(){return (S.role||'coord')==='coord';}", 'function isCoord(){return host.canEdit===true;}');
  script = replaceRequired(script, '>' + 'Uložit pro ' + '${fmt(e.ds)}</button>', '>' + 'Uložit do návrhu' + '</button>');
  script = replaceRequired(script, "  if(!isCoord())foot='<span", "  if(e.kind==='day'&&isCoord())foot+=medroxSharedActions(room,e);\n  if(!isCoord())foot='<span");
  script = replaceRequired(script, 'function canAct(a,t){if(isCoord()||VIEW_ACTS.has(a))return true;', "function canAct(a,t){if(MEDROX_MASTER_ACTIONS.has(a)||['role','rolePop','resetDemo'].includes(a))return false;if(isCoord()||VIEW_ACTS.has(a))return true;");
  script = replaceRequired(script, "if(t&&CH[t.dataset.ch]){if(!isCoord()", "if(t&&CH[t.dataset.ch]){if(MEDROX_MASTER_CHANGES.has(t.dataset.ch)){toast('Údaje sálů a oborů upravujte v hlavní aplikaci.');render();return;}if(!isCoord()");
  script = replaceRequired(script, "function hoursFor(room,ds){const dh=", "function hoursFor(room,ds){if(D._medrox&&D._medrox.closedDays&&D._medrox.closedDays[room.id+'|'+ds])return {from:'00:00',split:'00:00',to:'00:00',src:'closed'};const dh=");
  script = replaceRequired(script, "if(r.block&&!(ov&&planned)){r.lost=halves.filter(Boolean).length;RC.set(k,r);return r;}", "const restrictions=D.blocks.filter(b=>b.roomIds.includes(room.id)&&ds>=b.from&&ds<=b.to);const blocked=i=>restrictions.some(b=>!b.part||b.part==='full'||b.part===(i===0?'am':'pm'));r.blocked=[blocked(0),blocked(1)];r.restrictions=restrictions;if(!blocked(0)||!blocked(1))r.block=null;if(blocked(0)&&blocked(1)&&!(ov&&planned)){r.lost=halves.filter(Boolean).length;RC.set(k,r);return r;}");
  script = replaceRequired(script, 'const b=halves[i]; if(!b) continue;', 'const b=halves[i]; if(!b) continue;if(blocked(i)){r.lost++;continue;}');
  script = replaceRequired(script, "if(r.issues.length) inner+='<b class=\"dot\"></b>';", "if(!r.pacu&&!r.block&&r.blocked)r.blocked.forEach((blocked,i)=>{if(blocked){const restriction=medroxHalfRestriction(r,i);inner+='<i class=\"x '+(i===0?'am':'pm')+'\" title=\"'+esc(restriction?restriction.type:'Omezení sálu')+'\">'+(S.zoom==='week'?'<span>'+esc(restriction?restriction.type:'Omezení sálu')+'</span>':'')+'</i>';}});if(r.issues.length) inner+='<b class=\"dot\"></b>';");
  script = replaceRequired(script, 'return [0,1].map(i=>{const h=r.h[i];if(!h)return {src:', 'return [0,1].map(i=>{if(r.blocked&&r.blocked[i])return null;const h=r.h[i];if(!h)return {src:');
  script = replaceRequired(script, 'function freeAt(room,d){const r=R(room,d),di=r.di;if(di.weekend||di.holiday)return [null,null];', 'function freeAt(room,d){const r=R(room,d),di=r.di,H=hoursFor(room,d);if(di.weekend||di.holiday||tmin(H.to)<=tmin(H.from))return [null,null];');
  script = replaceRequired(script, 'if(!h){if(working)x.free+=v;continue;}', 'if(r.blocked&&r.blocked[i]){x.blk+=v;continue;}if(!h){if(working)x.free+=v;continue;}');
  script = replaceRequired(script, 'if(working||h){b.cap+=v;dy.cap+=v;}if(!h)continue;', 'if(working||h){b.cap+=v;dy.cap+=v;}if(r.blocked&&r.blocked[i]){b.blk+=v;dy.blk+=v;continue;}if(!h)continue;');
  // The upstream yearly grid and proposal engine must use the host's working
  // days and AM/PM restrictions, just like the detailed timeline and free slots.
  script = replaceRequired(script, 'o.days++;const r=R(room,d);', 'const H=hoursFor(room,d);if(tmin(H.to)<=tmin(H.from))continue;o.days++;const r=R(room,d);');
  script = replaceRequired(script, 'for(let j=0;j<2;j++){const h=r.h[j];o.cap++;if(!h)continue;', 'for(let j=0;j<2;j++){if(halfMin(H,j)<=0)continue;const h=r.h[j];o.cap++;if(medroxHalfRestriction(r,j)){o.blk++;continue;}if(!h)continue;');
  script = replaceRequired(script, "if(!a.days){cls+=' hol';tip.push('státní svátky – bez provozu');}", "if(!a.days){cls+=' hol';tip.push(a.hol?'státní svátky – bez provozu':'bez pracovní kapacity');}");
  script = replaceRequired(script, "tyWeek(t){S.zoom='week';S.anchor=t.dataset.d;render();scrollTo({top:0,behavior:RM()?'auto':'smooth'});}", "tyWeek(t){S.zoom='week';S.anchor=t.dataset.d;render();medroxSend({type:'scroll-top'});}");
  script = replaceRequired(script, 'for(const room of rooms){const r=R(room,d);\n      if(r.block&&!(r.src===\'override\'&&(r.h[0]||r.h[1]))){if(d>to||!r.lost||!r.slot)continue;const sl=r.slot,hs=[sl.a||null,sl.split?(sl.b||null):(sl.a||null)];\n        hs.forEach((h,i)=>{if(!h||!h.s||reqFor(h.s,d,i,room.site,room.id)||done.has(`${r.block.id}|${room.id}|${d}|${i}`))return;blk.push({t:\'blk\',id:\'b|\'+plKey(room.id,d,i),room,d,i,s:h.s,an:h.an,b:r.block});});continue;}',
    'for(const room of rooms){const H=hoursFor(room,d);if(tmin(H.to)<=tmin(H.from))continue;const r=R(room,d);\n      if(d<=to&&r.lost&&r.slot){const sl=r.slot,hs=[sl.a||null,sl.split?(sl.b||null):(sl.a||null)];\n        hs.forEach((h,i)=>{const b=medroxHalfRestriction(r,i);if(!b||halfMin(H,i)<=0||!h||!h.s||reqFor(h.s,d,i,room.site,room.id)||done.has(`${b.id}|${room.id}|${d}|${i}`))return;blk.push({t:\'blk\',id:\'b|\'+plKey(room.id,d,i),room,d,i,s:h.s,an:h.an,b});});}');
  script = replaceRequired(script, "const one=(h,i,full)=>{const span=full?' f':'';if(!h)return", "const one=(h,i,full)=>{const span=full?' f':'';const restriction=medroxHalfRestriction(r,i);if(restriction)return '<span class=\"wt-b blk\"><b>'+esc(restriction.type)+'</b><small>'+halfT(H,i)+'</small></span>';if(!h)return");
  script = replaceRequired(script, 'else if(r.h[0]||r.h[1]){const a=r.h[0],b=r.h[1];inner=', 'else if(r.h[0]||r.h[1]||(r.blocked&&r.blocked.some(Boolean))){const a=r.h[0],b=r.h[1];inner=');
  script = replaceRequired(script, 'hpChip(a):hpChip(a)+hpChip(b);', 'hpChip(a):medroxHalfChip(r,a,0)+medroxHalfChip(r,b,1);');
  script = replaceRequired(script, "else{const one=(x,lab)=>{if(!x)return", "else{const one=(x,lab)=>{const restriction=medroxHalfRestriction(r,lab==='odp'?1:0);if(restriction)return '<span class=\"bc-h2 blk\">'+esc(restriction.type)+'</span>';if(!x)return");
  script = replaceRequired(script, "else if(was)st=blk?'blk':'lost';", "else if(was)st=(blk||medroxHalfRestriction(r,i))?'blk':'lost';");
  script = replaceRequired(script, "st==='blk'?r.block.type.toLowerCase()", "st==='blk'?(medroxHalfRestriction(r,i)||r.block).type.toLowerCase()");
  // Preserve the upstream procedural 3D renderer and its editor. Its libraries
  // are bundled locally; the isolated document never fetches executable code.
  const loaderStart = script.indexOf('function m3Script(src){');
  const loaderEnd = script.indexOf('function m3Init(){', loaderStart);
  if (loaderStart < 0 || loaderEnd < loaderStart) throw new Error('Chybí místní adaptace 3D knihovny.');
  script = script.slice(0, loaderStart) + "function m3Load(){if(window.THREE&&window.THREE.REVISION==='128'){M3.libs=true;return Promise.resolve();}return Promise.reject(new Error('Místní 3D knihovna není dostupná.'));}\n" + script.slice(loaderEnd);
  script = replaceRequired(script, "const M3_LIB='https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/';", '');
  script = replaceRequired(script, '3D knihovnu se nepodařilo načíst. Zkontrolujte připojení k internetu a obnovte stránku.', 'Místní 3D knihovnu se nepodařilo načíst. Obnovte podklady plánovače.');
  // Keep the original model mounted, but never animate it behind the native
  // campus view. The mount guard also covers pending library-load callbacks.
  script = replaceRequired(script, 'function m3Mount(){', 'function m3Mount(){if(!medroxPresented){m3Stop();return;}');
  script = replaceRequired(script, 'function m3Loop(t){', 'function m3Loop(t){if(!medroxPresented){m3Stop();return;}');
  script = replaceRequired(script, 'function kmMount(){', 'function kmMount(){if(!medroxPresented){kmStop();return;}');
  script = replaceRequired(script, 'function kmLoop(t){', 'function kmLoop(t){if(!medroxPresented){kmStop();return;}');
  script = replaceRequired(script, '<div class="m3-view"><span class="m3-cap">3D pohled</span>', `<div class="m3-view"><span class="m3-cap">Zobrazení</span><div class="medrox-model-skin"><button data-act="medroxModelSkin" data-v="glass" aria-pressed="\${o.skin!=='xray'}" class="\${o.skin!=='xray'?'on':''}">Budova</button><button data-act="medroxModelSkin" data-v="xray" aria-pressed="\${o.skin==='xray'}" class="\${o.skin==='xray'?'on':''}">Průhled</button></div>`);
  // Only the original operating-room model and editor are exposed.
  script = replaceRequired(script, "mp:{tab:'map'", "mp:{tab:'3d'");
  script = replaceRequired(script, "if(o.tab==='map'&&o.site!=='LB')o.tab='3d';", "if(o.tab==='map')o.tab='3d';");
  script = replaceRequired(script, "...(o.site==='LB'?[['map','Mapa areálu']]:[]),", '');
  // Upstream demo migrations must not add hospital master records, even when
  // restoring an older in-frame version/import without the latest flags.
  script = replaceRequired(script, 'if(!D.flags.cosgyn){', 'if(false){');
  script = replaceRequired(script, "function mpCampusSeed(site){if(site!=='LB')return {blds:[],amb:[],heli:[],links:[]};", 'function mpCampusSeed(site){return {blds:[],amb:[],heli:[],links:[]};');
  script = replaceRequired(script, "if(!M.bname)M.bname=site==='LB'?'Pavilon A – chirurgické obory':'Hlavní budova';", "if(!M.bname)M.bname='Modelová budova';");
  // Room codes are not verified building/floor identities. Await floorplans
  // and explicit ID mapping rather than silently locating clinical rooms.
  script = replaceRequired(script, "function kmGrpRooms(g){return D.rooms.filter(r=>r.site==='LB'&&r.active&&r.kind!=='pacu'&&g.re.test(r.code));}", 'function kmGrpRooms(g){return [];}');
  script = replaceRequired(script, "${mp.live?'Stav sálů živě':'Stav sálů podle plánu'}", 'Sály nejsou přiřazené k podlažím');
  script = replaceRequired(script, '<div class="m3-bot"><div class="m3-leg" id="km-leg">${kmLegHTML(kmCounts())}</div>${kmTimeHTML(tr)}</div>', '<div class="m3-bot"><p class="hint">Orientační mapa Liberec · přesné půdorysy, počty lůžek a přiřazení sálů čekají na podklady. Nezobrazuje živé kapacity.</p></div>');
  const mapViewStart = script.indexOf('function vMap(){');
  const mapKpis = script.indexOf('<div class="kpis k4">', mapViewStart);
  if (mapViewStart < 0 || mapKpis < mapViewStart) throw new Error('Chybí souhrn prostorového modelu.');
  script = script.slice(0, mapKpis) + script.slice(mapKpis).replace('<div class="kpis k4">', '<div class="kpis k4" style="${o.tab===\'map\'?\'display:none\':\'\'}">');
  const mapSeedStart = script.indexOf('function mapSeed(site){');
  const mapSeedEnd = script.indexOf('function mapOf(site){', mapSeedStart);
  if (mapSeedStart < 0 || mapSeedEnd < mapSeedStart) throw new Error('Chybí adaptace dispozice sálů.');
  script = script.slice(0, mapSeedStart) + 'function mapSeed(site){return medroxMapSeed(site);}\n' + script.slice(mapSeedEnd);
  script = replaceRequired(script, "if(!SITE[o.site])o.site='LB';", 'if(!SITE[o.site])o.site=SITES[0].id;');
  script = replaceRequired(script, 'Object.assign(o,{t0,t1,H});', "Object.assign(o,{t0,t1,H});if(t1<=t0){o.closed=true;o.why='mimo pracovní dobu';KC.set(key,o);return o;}");
  script = replaceRequired(script, "const h=r.h[i],l=bl[bl.length-1];if(h&&!h.released&&l&&l.h&&!l.h.released&&l.h.s===h.s&&l.h.an===h.an)l.b=b;else bl.push({a,b,h});", "const h=r.h[i],blocked=medroxHalfRestriction(r,i),l=bl[bl.length-1];if(b<=a)return;if(h&&!h.released&&!blocked&&l&&!l.blocked&&l.h&&!l.h.released&&l.h.s===h.s&&l.h.an===h.an)l.b=b;else bl.push({a,b,h,blocked});");
  script = replaceRequired(script, "for(const B of bl){if(!B.h||B.h.released)", "for(const B of bl){if(B.blocked){o.segs.push({a:B.a,b:B.b,k:'off',blk:B.blocked});continue;}if(!B.h||B.h.released)");
  script = replaceRequired(script, "let sub='';\n  if(g.k==='op')", "let sub='';\n  if(g.blk)sub=g.blk.type;else if(g.k==='op')");
  script = replaceRequired(script, "if(st.k==='off')return st.blk||!it.room?Infinity:20;", "if(st.k==='off')return Infinity;");
  // The authenticated host expands the existing frame over the whole application.
  script = replaceRequired(script, "mpFull(){const o=S.mp;o.full=!o.full;try{const de=document.documentElement;if(o.full){if(de.requestFullscreen&&!document.fullscreenElement)de.requestFullscreen().catch(()=>{});}else if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});}catch(e){}render();},", "mpFull(){S.mp.full=!S.mp.full;medroxSend({type:'fullscreen',active:S.mp.full});render();},");
  script = replaceRequired(script, 'mpTab(t){S.mp.tab=t.dataset.v;MD=null;CD=null;render();},', "mpTab(t){S.mp.tab=t.dataset.v;if(S.mp.full&&S.mp.tab!=='3d'){S.mp.full=false;medroxSend({type:'fullscreen',active:false});}MD=null;CD=null;render();},");
  script = replaceRequired(script, "Ukázkové rozvržení – upravte ho v editoru podle skutečné budovy.", 'Modelové rozvržení – nejde o skutečný půdorys nemocnice.');
  script = replaceRequired(script, "return ph('Provoz','Operační sály 3D',seg)+`", "return ph('Provoz','Operační sály 3D',seg)+`<div class=\"note warn medrox-model-notice\"><div><b>Modelová simulace podle plánu</b><p>Nejde o živý stav ani skutečný půdorys nemocnice. Výkony, úklid a časy transportu jsou modelové odhady, nikoli podklad pro klinické rozhodnutí.</p></div></div>");
  script = replaceRequired(script, 'Živý stav sálů podle plánu operativy:', 'Modelový stav sálů podle plánu operativy:');
  script = replaceRequired(script, "o.live?'Aktuální stav operačních sálů v reálném čase':'Stav operačních sálů podle plánu'", "o.live?'Modelová simulace · aktuální čas':'Modelová simulace podle plánu'");
  script = replaceRequired(script, '<i></i>Živě</button>', '<i></i>Teď</button>');
  // Upstream demo IDs doubled as short labels (CHI, ORT). Host department IDs
  // are opaque: resolve names at display time without changing plan keys/colors.
  const modelStart = script.indexOf('const MCELL=2;');
  const modelEnd = script.indexOf('const SR=[', modelStart);
  if (modelStart < 0 || modelEnd < modelStart) throw new Error('Chybí popisky prostorového modelu.');
  let model = script.slice(modelStart, modelEnd);
  for (const [before, after] of [
    ['${g.s} · ${g.an}', '${specName(g.s)} · ${g.an}'],
    ['${g.s} · začátek', '${specName(g.s)} · začátek'],
    ['uvolněno · ${g.rel}', 'uvolněno · ${specName(g.rel)}'],
    ["(it.specs||[]).join(' · ')", "(it.specs||[]).map(specName).join(' · ')"],
    ["it.specs.join(', ')", "it.specs.map(specName).join(', ')"],
    ["f.specs.join(', ')", "f.specs.map(specName).join(', ')"],
    ['esc(g.s)', 'esc(specName(g.s))'],
    ['esc(x.h.s)', 'esc(specName(x.h.s))'],
    ['esc(h.s)', 'esc(specName(h.s))'],
    ['esc(c.s)', 'esc(specName(c.s))'],
  ]) model = replaceRequired(model, before, after);
  script = script.slice(0, modelStart) + model + script.slice(modelEnd);
  script = replaceRequired(script, 'data:vData,', 'data:vMedroxData,');
  script = replaceRequired(script, 'timeline:vTimeline,rooms:vRooms,', 'timeline:vTimeline,rooms:vMedroxRooms,');
  script = replaceRequired(script, '<small>Krajská nemocnice Liberec</small>', '<small>${esc((SITES[0]||{}).name||\'Pracovní návrh\')}</small>');
  // Navigation belongs to the application's native toolbar, not a second shell.
  script = replaceRequired(script, "$('#side').innerHTML=sideHTML();", "$('#side').innerHTML='';");
  script = replaceRequired(script, '  savePrefs();\n}\naddEventListener(\'beforeprint\'', '  medroxBlockContrast();savePrefs();medroxNotifyView();medroxReportHeight();\n}\naddEventListener(\'beforeprint\'');
  script = replaceRequired(script, 'booted=true; if(!D.pub)', "if(typeof host.initialView==='string'&&medroxAllowedViews().includes(host.initialView))S.view=host.initialView;booted=true; if(!D.pub)");
  script = replaceRequired(script,
    "if(y+h>innerHeight-8&&r.top-h-6>8)y=r.top-h-6;host.style.left=x+'px';host.style.top=Math.max(8,y)+'px';}",
    "const vp=medroxViewport();if(y+h>vp.top+vp.height-8&&r.top-h-6>vp.top+8)y=r.top-h-6;host.style.left=x+'px';host.style.top=Math.max(vp.top+8,Math.min(y,vp.top+vp.height-h-8))+'px';}");
  // The updated upstream uses the same placement formula for its custom select.
  script = replaceRequired(script,
    "if(y+h>innerHeight-8&&r.top-h-6>8)y=r.top-h-6;host.style.left=x+'px';host.style.top=Math.max(8,y)+'px';}",
    "const vp=medroxViewport();if(y+h>vp.top+vp.height-8&&r.top-h-6>vp.top+8)y=r.top-h-6;host.style.left=x+'px';host.style.top=Math.max(vp.top+8,Math.min(y,vp.top+vp.height-h-8))+'px';}");
  script = replaceRequired(script,
    "function placeTip(e){const r=tip.getBoundingClientRect();let x=e.clientX+14,y=e.clientY+16;if(x+r.width>innerWidth-8)x=e.clientX-r.width-14;if(y+r.height>innerHeight-8)y=e.clientY-r.height-14;tip.style.left=Math.max(8,x)+'px';tip.style.top=Math.max(8,y)+'px';}",
    "function placeTip(e){const r=tip.getBoundingClientRect(),vp=medroxViewport();let x=e.clientX+14,y=e.clientY+16;if(x+r.width>innerWidth-8)x=e.clientX-r.width-14;if(y+r.height>vp.top+vp.height-8)y=e.clientY-r.height-14;tip.style.left=Math.max(8,x)+'px';tip.style.top=Math.max(vp.top+8,y)+'px';}");
  const extension = `
const medroxTerrainDataURI=${JSON.stringify(terrainDataURI)};
function medroxFreeCalendar(slots,spec,from,weeks){
  const byDay=new Map();slots.forEach(x=>{if(!byDay.has(x.d))byDay.set(x.d,[]);byDay.get(x.d).push(x);});
  const start=addD(from,1-isoDow(from)),end=addD(from,weeks*7-1);
  let html='<div class="medrox-free-calendar"><div class="medrox-free-weekdays">'+['Po','Út','St','Čt','Pá','So','Ne'].map(d=>'<span>'+d+'</span>').join('')+'</div>';
  for(let week=start;week<=end;week=addD(week,7)){
    html+='<div class="medrox-free-week">';
    for(let day=0;day<7;day++){
      const d=addD(week,day),items=byDay.get(d)||[],outside=d<from||d>end;
      html+='<button type="button" class="medrox-free-day'+(S.medroxFreeDay===d?' selected':'')+(day>4?' weekend':'')+'" data-act="medroxFreeDay" data-v="'+d+'"'+(outside?' disabled':'')+' aria-expanded="'+(S.medroxFreeDay===d)+'"><span>'+fmt(d)+'</span><strong>'+ (outside?'—':items.length?fmtN(items.reduce((sum,x)=>sum+x.h,0))+' h':'—')+'</strong><small>'+(outside?'Mimo období':items.length?items.length+' termínů':'Bez volné kapacity')+'</small></button>';
    }
    html+='</div>';
    if(S.medroxFreeDay>=week&&S.medroxFreeDay<=addD(week,6)){
      const entries=byDay.get(S.medroxFreeDay)||[];
      html+='<section class="medrox-free-detail"><h3>'+fmtY(S.medroxFreeDay)+' · Volné kapacity</h3>'+ (entries.length?entries.map(x=>slotRow(x,spec)).join(''):empty('Žádná volná kapacita pro zvolené filtry.'))+'</section>';
    }
  }
  return html+'</div>';
}
ACT.medroxFreeDay=t=>{S.medroxFreeDay=S.medroxFreeDay===t.dataset.v?null:t.dataset.v;render();};
VIEW_ACTS.add('medroxFreeDay');
let medroxLastHeight=0,medroxVisible=null,medroxPresented=true;
function medroxBlockContrast(){
  document.querySelectorAll('.wt-b:not(.LA):not(.rel):not(.free),.b:not(.LA):not(.rel),.tp,.hp,.mc,.bc-bar,.bc-mine,.bc-h2,.bpr-ty,.bpr-cal td span,.bpr-lg i,.rg-wh i,.hs-b,.ty-t:not(.st)').forEach(el=>{
    const fill=getComputedStyle(el).backgroundColor;
    const rgb=fill.match(/[0-9.]+/g);
    if(!rgb||rgb.length<3||(rgb.length>3&&Number(rgb[3])===0))return;
    const linear=rgb.slice(0,3).map(v=>{const c=Number(v)/(fill.startsWith('color(srgb ')?1:255);return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);});
    const luminance=.2126*linear[0]+.7152*linear[1]+.0722*linear[2];
    el.style.setProperty('--block-ink',luminance>.179?'#000000':'#ffffff');
    el.style.color='var(--block-ink)';
  });
}
// Timeline rows are also rebuilt on resize and print, outside render().
const medroxDrawTimeline=drawTimeline;
drawTimeline=function(...args){
  try{return medroxDrawTimeline.apply(this,args);}
  finally{medroxBlockContrast();}
};
// Landscape presentation follows the editable model; it never creates clinical rooms.
const medroxModelAssets=m3Assets;
m3Assets=function(){
  const G=medroxModelAssets(),m=G.mat,L=M3.light;
  const surface=(name,color,rough,metal)=>{const a=m[name];if(!a)return;a.color.set(color);if(rough!=null)a.roughness=rough;if(metal!=null)a.metalness=metal;};
  surface('floor',L?0xaebdce:0x35485e,.8,.08);surface('hall',L?0x94abc2:0x26374d,.65,.12);
  surface('slab',L?0xb7c5d5:0x536b85,.6,.16);surface('slabT',L?0xb7c5d5:0x455e78,.6,.16);m.slabT.opacity=.94;
  surface('post',L?0x5e738d:0x4d6882,.45,.45);surface('glass',0x688cba,.16,.35);m.glass.opacity=.08;
  surface('shaft',0x709ac3,.18,.25);m.shaft.opacity=.12;
  ['slabE','shaftE','frameN','topN'].forEach(n=>{m[n].color.set(0x82b6e8);m[n].opacity=.25;});
  return G;
};
const medroxModelBase=m3Base;
m3Base=function(M){
  medroxModelBase(M);
  const T=THREE,G=M3.G,L=M3.light,scene=M3.scene,cut=S.mp.skin==='xray'||S.mp.floor!=='all';
  scene.background=new T.Color(L?0xc1d3e8:0x071326);scene.fog=new T.FogExp2(L?0xc1d3e8:0x071326,.0045);
  scene.children.forEach(q=>{if(q.isLight){if(q.isDirectionalLight){q.color.set(0xc7ddff);q.intensity=L?.8:.8;if(q.shadow){q.shadow.bias=-.002;q.shadow.normalBias=.15;}}else if(q.isHemisphereLight){q.color.set(0x86b7ed);q.groundColor.set(0x0b182d);q.intensity=L?.65:.55;}else q.intensity=.28;}
    if(q.isMesh&&q.geometry===G.geo.plane){if(q.material.isMeshStandardMaterial){q.position.y=-3;q.material.color.set(L?0x708bad:0x182b46);q.material.roughness=1;}else q.visible=false;}});
  M3.renderer.toneMapping=T.ACESFilmicToneMapping;M3.renderer.toneMappingExposure=L?.9:1.05;if(M3.renderer.shadowMap)M3.renderer.shadowMap.enabled=true;if(M3.camera){M3.camera.near=2;M3.camera.far=900;M3.camera.updateProjectionMatrix();}
  const arch=new T.Group();arch.name='medrox-architectural-envelope';M3.base.add(arch);
  const concrete=new T.MeshStandardMaterial({color:L?0xbacbdf:0x677d98,roughness:.8,metalness:.08});
  const metal=new T.MeshStandardMaterial({color:0x334b69,roughness:.55,metalness:.45});
  const glass=new T.MeshPhysicalMaterial({color:0x79a9d8,roughness:.15,metalness:.3,transparent:true,opacity:cut?.025:.3,depthWrite:false,side:T.DoubleSide});
  const windowMat=new T.MeshStandardMaterial({color:0x777059,emissive:0xffbd58,emissiveIntensity:L?.3:.9,roughness:.4,metalness:.15});
  const darkWindow=new T.MeshStandardMaterial({color:0x142c49,roughness:.25,metalness:.48});
  const edge=new T.LineBasicMaterial({color:0x78bdff,transparent:true,opacity:cut?.5:.13});
  const road=new T.MeshStandardMaterial({color:L?0x485e77:0x1d2c43,roughness:.95});
  const marking=new T.MeshBasicMaterial({color:0x9ebbd8,transparent:true,opacity:.6});
  const box=(mat,w,h,d,x,y,z)=>{const q=new T.Mesh(G.geo.box,mat);q.scale.set(w,h,d);q.position.set(x,y,z);q.castShadow=!mat.transparent;q.receiveShadow=h>.6;arch.add(q);return q;};
  const W=M.W,H=M.H,fl=mpFloors(M),idx=mpFloorIdx(M),FH=M3.FH*S.mp.ex;
  if(!cut)M3.base.children.forEach(q=>{if(q.isGroup&&q.children[0]?.material===G.mat.slabT)q.visible=false;});
  M3.base.traverse(q=>{if(q.isMesh&&q.material===G.mat.heliMark)q.position.y+=.15;});
  // A real image texture grounds the scene; the frame still has no network access.
  if(medroxTerrainDataURI){const tex=new T.TextureLoader().load(medroxTerrainDataURI);tex.encoding=T.sRGBEncoding;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(5,5);tex.anisotropy=4;
    const land=new T.Mesh(new T.PlaneGeometry(420,420),new T.MeshStandardMaterial({map:tex,color:L?0xb7c6a3:0x7396bc,roughness:1}));land.rotation.x=-Math.PI/2;land.position.y=-1;land.receiveShadow=false;arch.add(land);}
  const pad=box(concrete,W+12,.18,H+12,0,-.25,0);pad.name='model-plaza';
  // Access loop, pedestrian paths and parking are schematic decoration outside the model footprint.
  const RX=W+32,RZ=H+29;
  [-1,1].forEach(s=>{box(road,RX, .04,5.8,0,-.13,s*RZ/2);box(road,5.8,.04,RZ,s*RX/2,-.13,0);
    for(let x=-RX/2+4;x<RX/2-3;x+=4)box(marking,1.7,.014,.065,x,-.1,s*RZ/2);
    for(let z=-RZ/2+4;z<RZ/2-3;z+=4)box(marking,.065,.014,1.7,s*RX/2,-.1,z);
  });
  const pz=H/2+8;
  for(let n=0;n<18;n++){const x=-W/2+2+n*(W-4)/18;box(marking,.05,.018,3,x,-.08,pz);}
  // Solid building envelope and warm windows in exterior view; floor cutaway stays inspectable.
  fl.forEach(f=>{
    const i=idx[f.lv];if(S.mp.floor!=='all'&&i>idx[+S.mp.floor])return;
    const y=i*FH,hh=Math.min(FH-.25,3.1);
    [-1,1].forEach(sign=>{
      box(concrete,W+1.8,.22,.5,0,y-.04,sign*(H/2+.5));box(concrete,.5,.22,H+1.8,sign*(W/2+.5),y-.04,0);
      const paneA=box(glass,W+1.2,hh,.035,0,y+hh/2,sign*(H/2+.6));const paneB=box(glass,.035,hh,H+1.2,sign*(W/2+.6),y+hh/2,0);paneA.name=paneB.name='facade-pane';
      if(!cut){
        for(let x=-W/2+1;x<W/2;x+=1.8){box(metal,.09,hh,.12,x,y+hh/2,sign*(H/2+.66));const win=box((Math.floor(x+W/2)+i*3)%5===0?darkWindow:windowMat,1.25,1.18,.06,x+.72,y+1.28,sign*(H/2+.68));win.name='exterior-window';}
        for(let z=-H/2+1;z<H/2;z+=1.8){box(metal,.12,hh,.09,sign*(W/2+.66),y+hh/2,z);box((Math.floor(z+H/2)+i)%5===0?darkWindow:windowMat,.06,1.18,1.25,sign*(W/2+.68),y+1.28,z+.72);}
        box(concrete,W+1.4,.65,.1,0,y+hh-.15,sign*(H/2+.7));box(concrete,.1,.65,H+1.4,sign*(W/2+.7),y+hh-.15,0);
      }
    });
  });
  if(!cut){
    const roofY=(fl.length-1)*FH+3.25;
    const roof=box(concrete,W+1.9,.28,H+1.9,0,roofY,0);roof.name='exterior-roof';
    [-1,1].forEach(s=>{box(metal,W+2,.42,.2,0,roofY+.25,s*(H/2+.9));box(metal,.2,.42,H+2,s*(W/2+.9),roofY+.25,0);});
    for(let n=0;n<8;n++){const x=-W*.3+(n%4)*W*.19,z=(n<4?-1:1)*H*.26;box(metal,3,.85,1.8,x,roofY+.57,z);box(concrete,2.8,.12,1.6,x,roofY+1.05,z);for(let k=0;k<5;k++)box(darkWindow,2.5,.03,.08,x,roofY+1.13,z-.6+k*.3);}
    const solar=new T.MeshStandardMaterial({color:0x213c58,roughness:.22,metalness:.6});for(let n=0;n<10;n++){const q=box(solar,2.9,.08,2.1,-W*.35+(n%5)*3.6,roofY+.34,(n<5?-.5:.5)*2.8);q.rotation.x=-.12;}
  }
  // Low, warm path lighting replaces the earlier neon blue stage.
  const lamp=new T.MeshBasicMaterial({color:0xffdfa0});for(let n=0;n<16;n++){const x=(n%8-3.5)*W/7,z=(n<8?-1:1)*(RZ/2-4);box(metal,.07,2.1,.07,x,.8,z);box(lamp,.38,.07,.22,x,1.9,z);const glow=new T.Mesh(G.geo.plane,new T.MeshBasicMaterial({map:G.tex.radial,color:0xffdc8e,transparent:true,opacity:.32,depthWrite:false,blending:T.AdditiveBlending}));glow.rotation.x=-Math.PI/2;glow.scale.set(6,6,1);glow.position.set(x,-.05,z);arch.add(glow);}
  if(M3.bloom){M3.bloom.strength=.3;M3.bloom.radius=.6;M3.bloom.threshold=.84;}
};
// Keep visible labels legible instead of stacking overlapping room names.
const medroxModelLabels=m3Labels;
m3Labels=function(){
  medroxModelLabels();if(!M3.labels||!M3.lbl)return;
  const stamp=performance.now();if(stamp-(M3.medroxLabelAt||0)<100)return;M3.medroxLabelAt=stamp;
  const taken=[],origin=M3.lbl.getBoundingClientRect();
  const labels=M3.labels.filter(L=>L.on).sort((a,b)=>(b.sel?1:0)-(a.sel?1:0));
  for(const L of labels){
    const rect=L.el.firstChild.getBoundingClientRect();
    const clash=taken.some(r=>rect.left<r.right+6&&rect.right>r.left-6&&rect.top<r.bottom+6&&rect.bottom>r.top-6);
    const left=rect.left-origin.left,top=rect.top-origin.top;const reserved=(left<350&&(top<290||rect.bottom>origin.bottom-330));const outside=reserved||rect.left<origin.left+14||rect.right>origin.right-100||rect.top<origin.top+90||rect.bottom>origin.bottom-110;
    if(outside||(clash&&!L.sel)){L.el.style.visibility='hidden';continue;}
    L.el.style.visibility='visible';taken.push(rect);
  }
};
const medroxModelCamera=m3Cam;
m3Cam=function(view,instant){
  medroxModelCamera(view,instant);
  if(view==='iso'&&S.mp.floor==='all'&&S.mp.skin!=='xray'){
    const M=mapCur(),g=M3.goal,mx=Math.max(M.W,M.H),wide=M3.w/M3.h>1.2;
    Object.assign(g,{r:mx*(wide?3.25:3.8),th:.68,ph:.8,tx:wide?-M.W*.22:0,ty:1,tz:0});
    if(instant)Object.assign(M3.orb,g);
  }
};
function medroxZoneHTML(M,states){
  const chosen=mpItem(M,S.mp.sel),room=chosen||(M.items.find(i=>i.k==='or'&&states[i.id]?.k==='op'))||M.items.find(i=>i.k==='or');
  if(!room)return '<div class="medrox-zone"><span class="medrox-zone-eyebrow">Přehled budovy</span><h4>'+esc(mpCurName())+'</h4><p>V modelu zatím nejsou umístěné sály.</p></div>';
  const st=states[room.id]||{k:'off'},status=MST[st.k]||MST.off,sp=st.s||(st.prev&&st.prev.s),count=M.items.filter(i=>i.k==='or').length;
  return '<section class="medrox-zone" aria-label="Vybraný sál"><div class="medrox-zone-eyebrow">'+ico('target')+'<span>'+(chosen?'Vybraný prostor':'Aktivní prostor')+'</span><button data-act="medroxAnalysis" title="Otevřít analýzu" aria-label="Otevřít analýzu">'+ico('arr')+'</button></div><h4>'+esc(mpTitle(room,true))+'</h4><p>'+esc(mpFloorName(M,room.lv))+(sp?' · '+esc(specName(sp)):'')+'</p><dl><div><dt>Stav</dt><dd style="--zone-state:'+status.c+'"><i></i>'+esc(status.n)+'</dd></div><div><dt>Čas simulace</dt><dd>'+hm(S.mp.t)+'</dd></div><div><dt>'+(st.b!=null?'Konec fáze':'Sály v modelu')+'</dt><dd>'+(st.b!=null?hm(st.b):count)+'</dd></div></dl><button class="medrox-zone-open" data-act="medroxInspect" data-v="'+esc(room.id)+'">Zobrazit podlaží '+ico('arr')+'</button></section>';
}
function medroxHighlight(M,states){
  const item=mpItem(M,S.mp.sel)||M.items.find(i=>i.k==='or'&&states[i.id]?.k==='op')||M.items.find(i=>i.k==='or');
  const key=[item?.id,S.mp.floor,S.mp.skin,M3.bkey].join('|');if(M3.medroxHighlightKey===key&&M3.medroxHighlight?.parent===M3.scene)return;
  if(M3.medroxHighlight){M3.scene.remove(M3.medroxHighlight);m3Dispose(M3.medroxHighlight);}M3.medroxHighlightKey=key;M3.medroxHighlight=null;
  if(!item||S.mp.floor!=='all'||S.mp.skin==='xray')return;
  const geometry=new THREE.EdgesGeometry(new THREE.BoxGeometry(item.w,2.5,item.h));
  const wire=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0x78bdff,transparent:true,opacity:.7,depthTest:false,depthWrite:false}));
  wire.position.set(item.x+item.w/2-M.W/2,(mpFloorIdx(M)[item.lv]||0)*M3.FH*S.mp.ex+1.3,item.y+item.h/2-M.H/2);wire.renderOrder=40;M3.scene.add(wire);M3.medroxHighlight=wire;
}
const medroxModelSync=m3Sync;
m3Sync=function(){medroxModelSync();medroxHighlight(mapCur(),M3.st||{});const slot=document.getElementById('medrox-zone-slot');if(slot){const html=medroxZoneHTML(mapCur(),M3.st||{});if(slot._html!==html){slot.innerHTML=html;slot._html=html;}}};
const medroxArchitectureHTML=mp3dHTML;
mp3dHTML=function(M){
  if(!S.mp.medroxExterior){S.mp.medroxExterior=true;S.mp.skin='glass';S.mp.floor='all';S.mp.ex=1;M3.fitKey='';}
  let html=medroxArchitectureHTML(M);
  const a=html.indexOf('<div class="m3-ttl">'),b=html.indexOf('<div class="m3-reg"',a);
  const hero='<div class="m3-ttl"><div class="medrox-scene-brand">'+ico('cube')+'<span>Medrox <b>Operatingroom</b></span></div><h3>Operační<br>sály 3D</h3><p>'+esc(mpCurName())+' · '+M.items.filter(i=>i.k==='or').length+' sálů</p><small>Prostorový přehled a simulace provozu.</small></div>';
  if(a>=0&&b>a)html=html.slice(0,a)+hero+html.slice(b);
  html=html.replace('class="m3-grid"','class="m3-grid medrox-estate'+(S.mp.medroxAnalysis?' analysis-open':'')+'"');
  html=html.replace('<div class="m3-ov">','<div class="m3-ov"><nav class="medrox-scene-nav" aria-label="Nástroje 3D přehledu"><button class="'+(S.mp.skin!=='xray'?'on':'')+'" data-act="medroxModelSkin" data-v="glass">'+ico('rooms')+'Přehled</button><button class="'+(S.mp.skin==='xray'?'on':'')+'" data-act="medroxModelSkin" data-v="xray">'+ico('layers')+'Průhled</button><button class="'+(S.mp.medroxAnalysis?'on':'')+'" data-act="medroxAnalysis" aria-expanded="'+!!S.mp.medroxAnalysis+'">'+ico('chart')+'Analýza</button><button data-act="mpTab" data-v="ed">'+ico('edit')+'Editor</button></nav><div id="medrox-zone-slot">'+medroxZoneHTML(M,mpStatAll(M))+'</div>');
  return html;
};
ACT.medroxModelSkin=t=>{const v=t.dataset.v;S.mp.skin=v==='xray'?'xray':'glass';if(v!=='xray')S.mp.floor='all';M3.bkey='';M3.fitKey='';render();};
ACT.medroxAnalysis=()=>{S.mp.medroxAnalysis=!S.mp.medroxAnalysis;render();};
ACT.medroxInspect=t=>{const it=mpItem(mapCur(),t.dataset.v);if(!it)return;S.mp.sel=it.id;S.mp.floor=String(it.lv);S.mp.skin='xray';M3.bkey='';M3.fitKey='';render();};
['medroxModelSkin','medroxAnalysis','medroxInspect'].forEach(a=>VIEW_ACTS.add(a));
const MEDROX_HOSPITAL=typeof host.hospitalName==='string'&&host.hospitalName.trim()?host.hospitalName.trim().slice(0,160):'Zdravotnické zařízení';
const MEDROX_HOSPITAL_SHORT=typeof host.hospitalShortName==='string'&&host.hospitalShortName.trim()?host.hospitalShortName.trim().slice(0,40):MEDROX_HOSPITAL;
// Tiskovou stránku otevírá hostitelská aplikace: rámec s neprůhledným původem
// nemůže zapisovat do vlastního nového okna. Když hostitel okno otevřít nemůže
// (zablokované okno), vrátí 'print-direct' a tiskne se přímo z rámce.
let medroxPendingPrint=null;
function medroxOpenPrint(title,inner){
  let doc;try{doc=printDocHTML(title,inner==null?viewPrintHTML():inner);}catch{return false;}
  medroxPendingPrint={inner};
  medroxSend({type:'print',title:String(title).slice(0,300),html:doc});
  return true;
}
function medroxPrintInFrame(){
  const pending=medroxPendingPrint;medroxPendingPrint=null;if(!pending)return;
  if(pending.inner==null){window.print();return;}
  const h=$('#prt');h.innerHTML=pending.inner;document.body.classList.add('prt-on');
  const done=()=>{document.body.classList.remove('prt-on');h.innerHTML='';removeEventListener('afterprint',done);};
  addEventListener('afterprint',done);
  // Vložené obrázky (např. snímek 3D modelu) se dekódují asynchronně; tisk na ně počká nejvýš 3 s.
  const images=Array.from(h.querySelectorAll('img'),image=>image.decode?image.decode().catch(()=>{}):Promise.resolve());
  Promise.race([Promise.all(images),new Promise(resolve=>setTimeout(resolve,3000))]).then(()=>window.print());
}
function medroxSend(message){parent.postMessage({protocol:'${OPERATIVITY_FRAME_PROTOCOL}',channel:host.channel,...message},'*');}
function medroxSharedChoices(room,edit){
  const resolved=R(room,edit.ds);
  if(room.kind==='pacu'||resolved.block||!same(edit.draft,toDraft(resolved.slot,room)))return [];
  const [am,pm]=resolved.h.map(half=>half&&!half.released?half.s:null);
  if(am&&am===pm)return [{part:'FULL_DAY',departmentId:am,label:'Celý den'}];
  return [am&&{part:'AM',departmentId:am,label:'Dopoledne'},pm&&{part:'PM',departmentId:pm,label:'Odpoledne'}].filter(Boolean);
}
function medroxSharedActions(room,edit){
  const choices=medroxSharedChoices(room,edit);
  const note='<span class="hint" style="flex-basis:100%">Úpravy nejprve uložte do návrhu. Pro dashboard a časovou osu otevřete uložený obor ve společném rozpisu.</span>';
  if(!choices.length)return note;
  return note+choices.map(choice=>'<button type="button" class="btn" data-act="medroxOpenShared" data-v="'+choice.part+'"><span>Do společného rozpisu</span> · <span>'+esc(choice.label)+'</span></button>').join('');
}
ACT.medroxOpenShared=function(target){
  const edit=S.edit;
  if(!isCoord()||edit?.kind!=='day'||!ROOM[edit.roomId])return;
  const choice=medroxSharedChoices(ROOM[edit.roomId],edit).find(item=>item.part===target.dataset.v);
  if(choice)medroxSend({type:'open-shared-assignment',roomId:edit.roomId,date:edit.ds,departmentId:choice.departmentId,part:choice.part});
};
function medroxAllowedViews(){return navList().flatMap(([,items])=>items.map(([view])=>view)).filter(view=>view!=='mine'&&Object.prototype.hasOwnProperty.call(VIEWS,view));}
function medroxNotifyView(){medroxSend({type:'view',view:S.view,allowedViews:medroxAllowedViews(),fullscreen:S.view==='map'&&S.mp?.tab==='3d'&&!!S.mp.full,counts:{alerts:ISSUES().length,requests:D.requests.filter(q=>q.status==='pending').length,free:(D.claims||[]).filter(c=>c.status==='pending').length}});}
function medroxReportHeight(){const app=$('.app');if(!app)return;const height=Math.ceil(app.getBoundingClientRect().height);if(Number.isFinite(height)&&height>0&&height!==medroxLastHeight){medroxLastHeight=height;medroxSend({type:'resize',height});}}
function medroxViewport(){return medroxVisible||{top:0,height:Math.max(1,innerHeight)};}
function medroxReceive(message){
  if(message.type==='appearance'){
    if((message.theme==='light'||message.theme==='dark')&&message.theme!==S.theme){S.theme=message.theme;applyTheme();render();}
    return;
  }
  if(message.type==='publish-preview'){
    if(!host.canEdit||typeof message.requestId!=='string'||typeof message.from!=='string'||typeof message.to!=='string')return;
    const from=message.from,to=message.to,start=Date.parse(from+'T00:00:00Z'),end=Date.parse(to+'T00:00:00Z');
    if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(from)||!/^\\d{4}-\\d{2}-\\d{2}$/.test(to)||!Number.isFinite(start)||!Number.isFinite(end)||end<start||end-start>365*86400000||!host.years.includes(Number(from.slice(0,4)))||!host.years.includes(Number(to.slice(0,4))))return;
    RC.clear();const slots=[];
    for(let time=start;time<=end;time+=86400000){const date=new Date(time).toISOString().slice(0,10);for(const room of D.rooms){
      const resolved=R(room,date);
      for(let i=0;i<2;i++){const half=resolved.h[i],blocked=medroxHalfRestriction(resolved,i);
        slots.push({roomId:room.id,date,dayPart:i===0?'AM':'PM',departmentId:!blocked&&half&&!half.released?half.s:null});
      }
    }}
    medroxSend({type:'publish-preview',requestId:message.requestId,slots});return;
  }
  if(message.type==='fullscreen'){
    if(typeof message.active!=='boolean'||!S.mp||message.active===!!S.mp.full)return;
    S.mp.full=message.active;render();return;
  }
  if(message.type==='print-direct'){medroxPrintInFrame();return;}
  if(message.type==='print-opened'){medroxPendingPrint=null;return;}
  if(message.type==='presentation'){
    if(typeof message.visible!=='boolean'||message.visible===medroxPresented)return;
    medroxPresented=message.visible;
    if(!medroxPresented){m3Stop();kmStop();}else if(S.view==='map'){if(S.mp.tab==='3d')m3Mount();else if(S.mp.tab==='map')kmMount();}
    return;
  }
  if(message.type==='sidebar-action'){
    const action=message.action;
    if(!['cmd','bulk','newReq','print'].includes(action)||(!host.canEdit&&['bulk','newReq'].includes(action)))return;
    const target={dataset:{act:action}};
    if(canAct(action,target)&&typeof ACT[action]==='function')ACT[action](target);
    return;
  }
  if(message.type==='viewport'){
    if(!Number.isFinite(message.top)||message.top<0||!Number.isFinite(message.height)||message.height<=0||message.height>20000)return;
    medroxVisible={top:message.top,height:message.height};
    document.documentElement.style.setProperty('--medrox-visible-top',message.top+'px');
    document.documentElement.style.setProperty('--medrox-visible-height',message.height+'px');
    document.documentElement.style.setProperty('--medrox-scene-height',Math.max(440,Math.min(780,Math.round(message.height*.78)))+'px');
    if(DP.id)placeDP();if(SPK.el)placeSP();return;
  }
  if(message.type!=='navigate'||typeof message.view!=='string'||!medroxAllowedViews().includes(message.view))return;
  const target={dataset:{v:message.view}};if(!canAct('go',target))return;
  S.edit=null;S.bulk=null;S.fix=null;S.help=false;S.reloc=null;S.printInfo=false;S.rolePop=false;
  closeDP();spClose();cmdClose();if(BOARD)boardClose();tip.hidden=true;renderDrawer();renderModal();ACT.go(target);
}
function medroxObserve(){const app=$('.app');if(app&&typeof ResizeObserver==='function')new ResizeObserver(medroxReportHeight).observe(app);addEventListener('resize',medroxReportHeight);addEventListener('keydown',event=>{if(event.key==='Escape'&&S.mp&&S.mp.full){S.mp.full=false;medroxSend({type:'fullscreen',active:false});render();}});medroxReportHeight();}
function vMedroxData(){return '<div class="note warn"><div><b>Verze a historie platí do zavření plánovače.</b><p>Pracovní návrh se ukládá místně. Pro trvalou samostatnou zálohu použijte Stáhnout návrh v horní liště aplikace.</p></div></div>'+vData();}
const MEDROX_MASTER_ACTIONS=new Set(['addRoom','delRoom','roomAn','specColor','addSpec','delSpec','rcSet','rcOpen','hSave','hSaveGroup','hReset','addGroup','delGroup']);
const MEDROX_MASTER_CHANGES=new Set(['roomKind','roomName','roomCode','roomSite','roomActive','roomLoc','pacuF','specName','rcCustom','groupName']);
// Guard direct command-palette callbacks as well as delegated button actions.
[...MEDROX_MASTER_ACTIONS,'role','rolePop','resetDemo'].forEach(action=>{if(ACT[action])ACT[action]=()=>toast('Přístup a údaje spravuje hlavní aplikace.');});
function medroxHalfRestriction(r,i){return (r.restrictions||[]).find(block=>!block.part||block.part==='full'||block.part===(i===0?'am':'pm'))||null;}
function medroxHalfChip(r,h,i){const restriction=medroxHalfRestriction(r,i);return restriction?'<span class="hp x">'+esc(restriction.type)+'</span>':hpChip(h);}
function vMedroxRooms(){return ph('Podklady aplikace','Sály a obory')+'<div class="stack"><section class="card"><h2>Údaje ze společné aplikace</h2><p class="hint">Názvy, vybavení a barvy jsou podklady pro čtení. Sály a obory spravujte v Nastavení hlavní aplikace; zde upravujete pouze pracovní plán.</p><div class="ovx"><table class="tb"><thead><tr><th>Sál</th><th>Skupina</th><th>Pracoviště</th></tr></thead><tbody>'+D.rooms.map(room=>'<tr><th>'+esc(room.name)+'</th><td>'+esc(gName(room.group))+'</td><td>'+esc((SITE[room.site]||{}).name||'')+'</td></tr>').join('')+'</tbody></table></div></section>'+seasonCard()+'<section class="card" id="tpl-card"><div class="card-h"><h2>Týdenní šablona provozu</h2>'+tplSel()+'</div><p class="hint">Změny této šablony jsou součástí místního pracovního návrhu.</p><div class="ovx">'+tplGrid()+'</div></section><section class="card"><h2>Operační obory</h2><div class="tags">'+D.specs.map(spec=>'<span class="chip st" style="--c:'+spec.c+'"><i></i>'+esc(spec.name)+'</span>').join('')+'</div></section></div>';}
const medroxOriginalImportCheck=impCheck;
impCheck=function(text){
  try{
    if(typeof text!=='string'||text.length>8000000)throw new Error();
    const incoming=JSON.parse(text),metadata=incoming&&incoming._medrox,canonical=host.data;
    const sameIds=(items,known)=>Array.isArray(items)&&items.length===known.length&&new Set(items.map(item=>item&&item.id)).size===known.length&&items.every(item=>item&&known.some(record=>record.id===item.id));
    if(!incoming||incoming.v!==2||!metadata||metadata.hospitalId!==canonical._medrox.hospitalId||JSON.stringify(metadata.years)!==JSON.stringify(host.years)||!sameIds(incoming.rooms,canonical.rooms)||!sameIds(incoming.specs,canonical.specs)||!incoming.staff||!incoming.staff.norm||!incoming.staff.cap)throw new Error();
    incoming.rooms=canonical.rooms.map(room=>({...room}));incoming.specs=canonical.specs.map(spec=>({...spec}));incoming._medrox=JSON.parse(JSON.stringify(canonical._medrox));
    medroxOriginalImportCheck(JSON.stringify(incoming));
  }catch{S.imp={text:typeof text==='string'?text:'',ok:false,err:'Záloha neodpovídá aktuální nemocnici, období nebo načteným sálům a oborům.'};}
};
function medroxMapSeed(site){
  const rooms=D.rooms.filter(room=>room.site===site&&room.active),ors=rooms.filter(room=>room.kind!=='pacu'),pacus=rooms.filter(room=>room.kind==='pacu');
  const count=Math.max(1,Math.ceil((ors.length+pacus.length)/6)),floors=[{lv:0,name:'1. NP · Modelové zázemí'}],items=[];let next=0;
  const add=(k,lv,x,y,w,h,more={})=>items.push({id:'medrox-map-'+site+'-'+(++next),k,lv,x,y,w,h,name:MK[k].n,...more});
  for(let lv=1;lv<=count;lv++)floors.push({lv,name:(lv+1)+'. NP · Modelové sály '+lv});
  floors.forEach(({lv})=>{add('hall',lv,1,13,46,2,{name:'Modelová hlavní chodba'});add('stair',lv,25,9,3,4,{name:'Modelové schodiště'});});
  add('elev',0,22,9,3,4,{name:'Modelový lůžkový výtah',lv1:count});
  add('ward',0,2,3,18,10,{name:'Modelová lůžková stanice',specs:D.specs.map(spec=>spec.id),beds:0});
  add('er',0,28,3,18,10,{name:'Modelový příjem',beds:0});
  add('icu',0,2,15,12,9,{name:'Modelová JIP',beds:0});
  add('pacu',0,15,15,10,9,{name:'Modelový dospávací pokoj',beds:0});
  add('other',0,28,15,18,9,{name:'Modelová centrální sterilizace'});
  [...ors,...pacus].forEach((room,index)=>{const lv=1+Math.floor(index/6),slot=index%6;add(room.kind==='pacu'?'pacu':'or',lv,2+(slot%3)*6+(slot>=3?26:0),3,6,10,{room:room.id,name:room.name});});
  for(let lv=1;lv<=count;lv++){add('staff',lv,2,15,12,9,{name:'Modelové zázemí personálu'});add('other',lv,28,15,18,9,{name:'Modelová přípravna'});}
  return {W:48,H:28,floors,items,schematic:true};
}
`;
  // Install the custom action before boot() renders or handles any interaction.
  script = replaceRequired(script, 'let booted=false;', extension + '\nlet booted=false;');
  const bridge = `
'use strict';
(()=>{
  const protocol='${OPERATIVITY_FRAME_PROTOCOL}';let initialized=false,channel=null,receive=null;
  function launch(host){
    const memory=new Map([['knl-rozpis-data-v1',JSON.stringify(host.data)]]);let launched=false;
    const localStorage={getItem:key=>memory.has(String(key))?memory.get(String(key)):null,setItem(key,value){key=String(key);value=String(value);const changed=memory.get(key)!==value;memory.set(key,value);if(launched&&host.canEdit&&changed&&key==='knl-rozpis-data-v1'){let data;try{data=JSON.parse(value);}catch{return;}parent.postMessage({protocol,type:'draft',channel:host.channel,data},'*');}},removeItem:key=>memory.delete(String(key)),clear:()=>memory.clear()};
    ${threeRuntime ? `(function(){\n${threeRuntime}\n}).call(window);` : ''}
    ${script}
    ${plannerLanguageInstaller()}
    launched=true;receive=message=>{if(message.type==='language'){setPlannerLanguage(message.language);return;}medroxReceive(message);};medroxObserve();
  }
  addEventListener('message',event=>{
    const message=event.data;if(event.source!==parent||!message||message.protocol!==protocol)return;
    if(initialized){if(message.channel===channel&&receive)receive(message);return;}
    if(message.type!=='init'||typeof message.channel!=='string'||!message.channel||!message.data)return;
    const host=message.data;
    if(!host.data||host.data.v!==2||!Array.isArray(host.data.rooms)||!Array.isArray(host.data.specs)||!Array.isArray(host.data.groups)||!Array.isArray(host.sites)||!host.sites.length||!Array.isArray(host.years)||!host.years.length||!host.years.every(y=>Number.isInteger(y)&&y>=2020&&y<=2100)||typeof host.canEdit!=='boolean')return;
    initialized=true;channel=message.channel;
    try{launch(Object.freeze({...host,channel:message.channel,theme:host.theme==='light'?'light':'dark'}));}catch{parent.postMessage({protocol,type:'error',channel:message.channel},'*');}
  });
  parent.postMessage({protocol,type:'ready'},'*');
})();
`;
  const style = `<style>
.rolew,[data-act="resetDemo"],#view > .ph{display:none!important}.top .srch{display:inline-flex}
html,body{height:auto!important;min-height:0!important;background:transparent!important;background-image:none!important;overflow:hidden!important}body{padding:0!important}
.app,.app.mini{display:block!important;grid-template-columns:minmax(0,1fr)!important;max-width:none!important;margin:0!important;padding:0!important;border-radius:0!important;background:transparent!important;min-height:0!important;transition:none!important}
#side,.brand{display:none!important}.main{min-width:0;gap:18px}.panel#view{background:transparent!important;border:0!important;box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;border-radius:0!important;padding:0!important;min-height:0!important}
#top{display:none}
.bc-side .bc-room{grid-template-columns:minmax(0,1fr);gap:6px}
.bc-side .bc-room code{display:block;min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
.bc-side .bc-hs{max-width:100%;min-width:0}.bc-side,.pl-srcs{max-height:none;overflow:visible}.spk{max-height:min(420px,calc(var(--medrox-visible-height,100vh) - 24px))}
.ph{align-items:center;gap:12px;margin-bottom:20px;padding:8px 0 16px;border-bottom:1px solid var(--line)}
.ph h1{font-size:24px;line-height:1.25;letter-spacing:-.025em;margin:0}.ph .eyebrow{font-size:10px;letter-spacing:.08em;margin-bottom:4px}
.ph-r{gap:6px;align-items:center}.ph-r .top-r{gap:6px}.ph-r .yr-note,.ph-r .status,.ph-r .srch,.ph-r [data-act="bulk"]{display:none}.ph-r .years{gap:4px}.ph-r .yr{font-size:14px;padding:8px}.ph-r .btn.sm{min-height:40px;padding:8px 12px}.ph-r .icon-btn{width:40px;height:40px}.ph-r .today{font-size:12px}
@media(max-width:767px){.ph h1{font-size:22px}.ph-r{width:100%;justify-content:flex-start}.ph-r .srch,.ph-r [data-act="bulk"]{display:inline-flex}.ph .eyebrow{max-width:100%;white-space:normal}}
.dw-wrap,.mo-wrap,.cmd-wrap,.board{top:var(--medrox-visible-top,0px)!important;bottom:auto!important;height:var(--medrox-visible-height,100vh)!important;min-height:0!important}
.mo{max-height:calc(var(--medrox-visible-height,100vh) - 32px)}.cmd-wrap{padding-top:min(64px,calc(var(--medrox-visible-height,100vh) * .1))}.cmd{max-height:calc(var(--medrox-visible-height,100vh) - 96px)}
.toast{top:calc(var(--medrox-visible-top,0px) + var(--medrox-visible-height,100vh) - 22px);bottom:auto;transform:translate(-50%,-100%)}
.m3-host{height:var(--medrox-scene-height,620px)!important;min-height:0!important}.m3-card.full{top:var(--medrox-visible-top,0px)!important;bottom:auto!important;height:var(--medrox-visible-height,800px)!important}.m3-card.full .m3-host{height:100%!important}.medrox-model-notice{margin-bottom:16px}
.c>.x.am{bottom:auto;height:calc(50% - 4px)}.c>.x.pm{top:auto;height:calc(50% - 4px)}.z-y .c>.x.am,.z-y .c>.x.pm{height:calc(50% - 2.5px)}
.medrox-free-weekdays,.medrox-free-week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
.medrox-free-weekdays{padding:8px 0;color:var(--ink-3);font-size:11px;text-align:center}
.medrox-free-week{margin-bottom:6px}
.medrox-free-day{display:grid;gap:5px;min-width:0;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--surface);color:var(--ink);text-align:left;cursor:pointer}
.medrox-free-day>span{font-size:11px;color:var(--ink-2)}.medrox-free-day strong{font-size:18px;font-weight:500}.medrox-free-day small{font-size:10px;color:var(--ink-3);overflow-wrap:anywhere}
.medrox-free-day:hover,.medrox-free-day.selected{border-color:var(--dot);background:color-mix(in srgb,var(--dot) 10%,var(--surface))}.medrox-free-day:focus-visible{outline:2px solid var(--dot);outline-offset:2px}.medrox-free-day:disabled{opacity:.35;cursor:default}
.medrox-free-detail{padding:14px;margin:8px 0 14px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}.medrox-free-detail h3{margin:0 0 10px;font-size:14px}
@media(max-width:600px){.medrox-free-week,.medrox-free-weekdays{gap:3px}.medrox-free-day{padding:6px 3px}.medrox-free-day strong{font-size:14px}.medrox-free-day small{font-size:9px}}
/* Hatch remains visible, while text uses contrast against the actual block fill. */
.wt-b.blk{background-color:var(--c);background-image:repeating-linear-gradient(45deg,transparent 0 7px,rgba(0,0,0,.06) 7px 14px)}
.wt-b b,.wt-b small{color:inherit;opacity:1}
/* Architectural digital twin: restrained glass UI over the real WebGL model. */
#view:has(.m3-grid)>.kpis{display:none}
.m3-side .bd-r{display:grid;grid-template-columns:3px minmax(0,1fr) auto;gap:5px 9px;align-items:start;padding:12px 8px}
.m3-side .bd-r>i{grid-column:1;grid-row:1/3}
.m3-side .bd-r>b{grid-column:2;grid-row:1;min-width:0;white-space:normal;overflow-wrap:anywhere;font-size:12px;line-height:1.35}
.m3-side .bd-r>span{grid-column:2;grid-row:2;min-width:0;font-size:10px;line-height:1.4;white-space:normal;overflow:visible;overflow-wrap:anywhere;text-overflow:clip}.m3-side .bd-r>span small{white-space:normal;overflow:visible;overflow-wrap:anywhere;text-overflow:clip}
.m3-side .bd-r>em{grid-column:3;grid-row:1/3;max-width:90px;white-space:normal;text-align:center;font-size:8px;line-height:1.3}

.m3-grid{gap:18px;align-items:start}
.m3-grid .m3-card{border-radius:28px!important;border-color:rgba(152,215,224,.2)!important;box-shadow:0 28px 70px -38px #000b!important}
.m3-top{padding:26px 28px!important;gap:18px}
.m3-ttl h3{font-size:clamp(20px,2vw,30px)!important;font-weight:400!important;letter-spacing:-.04em}
.m3-ttl p{font-size:11px!important;color:#b2ccd2!important}
.m3-view{right:24px!important;border-radius:24px!important;background:rgba(16,39,47,.55)!important;border:1px solid rgba(194,232,234,.2)!important;backdrop-filter:blur(20px)!important;padding:12px 8px!important}
.m3-vb button,.m3-fls button{border-radius:50%!important;min-height:36px}
.m3-vb button:hover,.m3-fls button:hover{background:rgba(191,240,245,.15)!important}
.medrox-model-skin{display:grid;gap:3px;margin:2px 0 12px}
.medrox-model-skin button{all:unset;box-sizing:border-box;padding:7px 8px;text-align:center;font-size:10px;color:#c1d8dc;cursor:pointer;border-radius:12px}
.medrox-model-skin button.on{color:#f4feff;background:#94d6e425;box-shadow:inset 0 0 0 1px #b7eaf040}
.medrox-model-skin button:focus-visible{outline:2px solid #9be6ee;outline-offset:2px}
.m3-reg{border-radius:999px!important;background:rgba(14,32,39,.48)!important;border:1px solid #bbdce52b!important;backdrop-filter:blur(18px)}
.m3-reg button{border-radius:999px!important;font-weight:400!important;letter-spacing:0}
.m3-reg button.on{background:#9cdce529!important;box-shadow:inset 0 0 0 1px #c1e8e74a!important}
.m3-bot{padding:24px!important}
.m3-time{border-radius:999px!important;background:rgba(15,35,43,.7)!important;border-color:#bde7ea36!important;backdrop-filter:blur(24px)!important;padding:10px 14px!important}
.m3-leg{gap:6px!important}.m3-leg>span{border-radius:999px!important;background:#0e232c99!important;border-color:#afd7df2b!important;padding:6px 10px!important;backdrop-filter:blur(12px)}
.m3l>div{border-radius:8px!important;background:#112d36a8!important;border:1px solid #c5e5e847!important;backdrop-filter:blur(12px)!important;box-shadow:0 8px 24px -14px #0009!important;font-weight:400!important;letter-spacing:0!important}
.m3l b{font-weight:500!important;letter-spacing:0!important}
.m3o em{border-radius:4px!important}
.m3l.sel>div{border-color:#baf6ff!important;box-shadow:0 0 0 2px #88e5f333!important}
.m3l.m3f>div{border:0!important;border-left:1px solid #b8e4eb!important;background:transparent!important;border-radius:0!important;backdrop-filter:none!important;box-shadow:none!important}
.m3-side>.card{border-radius:22px!important;background:rgba(24,48,55,.52)!important;border:1px solid #a5cbd82b!important;backdrop-filter:blur(20px)!important;box-shadow:inset 0 1px #e9ffff0a!important}
.m3-side .card-t{font-size:11px;letter-spacing:.1em}.m3-side .hint{line-height:1.6}
.m3-side .seg{border-radius:16px;background:#061e2980!important}.m3-side .seg button{border-radius:12px}
:root[data-ui="light"] .m3-side .seg{background:#e2eceace!important}
:root[data-ui="light"] .m3-leg>span{background:#f1f7f2e0!important;border-color:#8ca9ad70!important;color:#18343c!important}
:root[data-ui="light"] .m3-side>.card{background:#f1f7f4ce!important;border-color:#acc2c3!important}
:root[data-ui="light"] .m3-ttl p{color:#3e5b62!important}
:root[data-ui="light"] .m3-view,:root[data-ui="light"] .m3-time,:root[data-ui="light"] .m3-reg{background:#eaf4f2ce!important;border-color:#779aa16b!important}
:root[data-ui="light"] .medrox-model-skin button{color:#29474e}
:root[data-ui="light"] .medrox-model-skin button.on{color:#16323b;background:#518c9529}
:root[data-ui="light"] .m3l>div{background:#f1f8f2d9!important;border-color:#78979b8c!important;color:#18343c!important}
@media(max-width:1100px){.m3-top{padding:18px!important;flex-wrap:wrap}.m3-ttl h3{font-size:22px!important}.m3-view{right:14px!important}.m3-bot{padding:14px!important}}
@media print{.medrox-model-skin{display:none!important}}
/* Estate composition: immersive landscape, quiet glass and an inspection card. */
:root[data-ui] .medrox-estate{position:relative;min-height:660px;display:block!important;padding:0!important;border:0!important;background:transparent!important;box-shadow:none!important}
:root[data-ui] .medrox-estate .m3-card{overflow:hidden;border-radius:26px!important;border:1px solid #c2d3ea23!important;background:#0d1218!important}
:root[data-ui] .medrox-estate .m3-host{height:max(660px,var(--medrox-scene-height,700px))!important}
:root[data-ui] .medrox-estate .m3-card.full .m3-host{height:100%!important}
:root[data-ui] .medrox-estate .m3-card.full .m3-top{padding:30px 36px!important}:root[data-ui] .medrox-estate .m3-card.full .medrox-scene-brand{margin-bottom:22px}:root[data-ui] .medrox-estate .m3-card.full .m3-ttl h3{font-size:clamp(36px,3.7vw,54px)!important}
:root[data-ui] .medrox-estate .m3-top{padding:54px 42px!important;display:block!important}
:root[data-ui] .medrox-estate .m3-ttl{max-width:320px;color:#fff}
.medrox-scene-brand{display:flex;align-items:center;gap:10px;margin-bottom:35px;font-size:14px;color:#e8edf4}
.medrox-scene-brand svg{width:25px;height:25px;color:#74a3e2}.medrox-scene-brand b{font-weight:400;opacity:.65;margin-left:4px}
:root[data-ui] .medrox-estate .m3-ttl h3{font-size:clamp(38px,4.1vw,64px)!important;font-weight:350!important;line-height:.98!important;letter-spacing:-.045em!important;color:#eff4fa!important;text-shadow:0 2px 24px #0007}
:root[data-ui] .medrox-estate .m3-ttl p{display:block;margin-top:18px!important;font-size:13px!important;line-height:1.5;color:#cbd2dc!important}
:root[data-ui] .medrox-estate .m3-ttl>small{display:block;font-size:11px;color:#b5becb;line-height:1.5;margin-top:3px}
:root[data-ui] .medrox-estate .m3-ov{padding:0!important}
:root[data-ui] .medrox-estate .m3-ov::before{height:400px;background:linear-gradient(180deg,#070b0fd9,#070b0f00)}
:root[data-ui] .medrox-estate .m3-ov::after{height:180px;background:linear-gradient(0deg,#070b0fe6,#070b0f00)}
.medrox-scene-nav{position:absolute;top:35px;right:34px;display:flex;gap:7px;pointer-events:auto}
.medrox-scene-nav button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:44px;padding:10px 17px;border:1px solid #c9d5e52e;border-radius:999px;background:#1c273666;color:#dce2ea;font:inherit;font-size:12px;backdrop-filter:blur(20px);cursor:pointer}
.medrox-scene-nav button svg{width:15px;height:15px}.medrox-scene-nav button.on{background:linear-gradient(110deg,#5990d852,#1c27369c 60%);border-color:#99bbe86b;color:#fff}
.medrox-scene-nav button:hover{background:#a4b9d42e}.medrox-scene-nav button:focus-visible,.medrox-zone button:focus-visible{outline:2px solid #9bbdea;outline-offset:3px}
:root[data-ui] .medrox-estate .m3-reg{position:absolute;right:35px;top:91px;max-width:calc(100% - 400px);background:#131a246b!important;border-color:#bccbdf2e!important;padding:3px}
:root[data-ui] .medrox-estate .m3-reg button{font-size:10px;padding:7px 10px;color:#c9d2dd!important}:root[data-ui] .medrox-estate .m3-reg button.on{background:#bccbdf1f!important;box-shadow:inset 0 0 0 1px #ccd6e335!important;color:#fff!important}
:root[data-ui] .medrox-estate .m3-view{right:20px!important;top:54%;padding:10px 5px!important;background:#18212e73!important;border-color:#d1ddec32!important;border-radius:999px!important;backdrop-filter:blur(18px)!important}
:root[data-ui] .medrox-estate .m3-view>.m3-cap,:root[data-ui] .medrox-estate .medrox-model-skin{display:none}
:root[data-ui] .medrox-estate .m3-vb button,:root[data-ui] .medrox-estate .m3-fls button{color:#d1d9e4!important;width:34px;height:32px;min-height:32px;font-weight:400}
:root[data-ui] .medrox-estate .m3-vb button.on,:root[data-ui] .medrox-estate .m3-fls button.on{background:#b8cce62b!important;box-shadow:inset 0 0 0 1px #cddcef4d!important;color:#fff!important}
:root[data-ui] .medrox-estate .m3-fls{border-color:#c5d4e82b}
#medrox-zone-slot{position:absolute;bottom:30px;left:38px;width:264px;pointer-events:auto;z-index:3}
.medrox-zone{padding:19px 20px 16px;background:linear-gradient(160deg,#364c694d,#17202d88);border:1px solid #cbdaed55;border-radius:22px;box-shadow:0 15px 35px #0002;backdrop-filter:blur(18px) brightness(.55);color:#e9eef5;overflow-wrap:anywhere}
.medrox-zone-eyebrow{display:flex;align-items:center;gap:7px;font-size:11px;line-height:1.4;color:#d8e0ea}.medrox-zone-eyebrow>svg{width:14px;height:14px}.medrox-zone-eyebrow>button{all:unset;margin-left:auto;display:grid;place-items:center;width:24px;height:24px;cursor:pointer}.medrox-zone-eyebrow>button>svg{width:17px;height:17px;transform:rotate(-45deg)}
.medrox-zone h4{margin:17px 0 5px;font-size:20px;font-weight:400;letter-spacing:-.03em;line-height:1.2;color:#fff}.medrox-zone p{font-size:10px;line-height:1.5;color:#b9c3cf;margin:0 0 17px}
.medrox-zone dl{margin:0;padding:11px 0 8px;border-top:1px solid #cbdaed2e;display:grid;gap:11px}.medrox-zone dl>div{display:flex;justify-content:space-between;gap:12px;align-items:center}.medrox-zone dt{color:#b3bdca;font-size:10px}.medrox-zone dd{margin:0;display:flex;align-items:center;gap:6px;font-size:11px;text-align:right;font-variant-numeric:tabular-nums}.medrox-zone dd i{width:6px;height:6px;border-radius:50%;background:var(--zone-state)}
.medrox-zone-open{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:40px;padding:9px 11px;margin-top:10px;background:#b0c9eb1f;border:1px solid #c5d6ed2e;border-radius:999px;font:inherit;font-size:10px;color:#e8eef5;cursor:pointer}.medrox-zone-open>svg{width:14px;height:14px}.medrox-zone-open:hover{background:#b0c9eb38}
:root[data-ui] .medrox-estate .m3-bot{margin:0!important;padding:0!important;position:absolute;bottom:29px;left:330px;right:95px;gap:12px}
:root[data-ui] .medrox-estate .m3-time{padding:8px 12px!important;background:#151e2aae!important;border-color:#c9d5e537!important;box-shadow:none!important}:root[data-ui] .medrox-estate .m3-tb{background:#afcaed!important;color:#1d2837!important;box-shadow:none!important;width:30px;height:30px}
:root[data-ui] .medrox-estate .m3-live{color:#cdd6e2!important;border-color:#c9d5e52e!important;font-size:9px}:root[data-ui] .medrox-estate #m3-clock{font-weight:400;font-size:18px}:root[data-ui] .medrox-estate .m3-tk{color:#99a6b8!important;font-size:8px}
:root[data-ui] .medrox-estate .m3-leg{gap:4px!important;justify-content:flex-end}:root[data-ui] .medrox-estate .m3-leg>span{padding:4px 7px!important;font-size:9px;color:#d3dae4!important;background:#151e2a8f!important;border-color:#cbd9eb1c!important}:root[data-ui] .medrox-estate .m3-leg i{width:5px;height:5px;box-shadow:none}:root[data-ui] .medrox-estate .m3-leg b{color:#fff!important}
:root[data-ui] .medrox-estate .m3-side{display:none!important}
:root[data-ui] .medrox-estate:has(.m3-card.full).analysis-open .m3-side{position:fixed!important;top:calc(var(--medrox-visible-top,0px) + 145px)!important;bottom:auto!important;height:calc(var(--medrox-visible-height,720px) - 270px);z-index:220!important}
:root[data-ui] .medrox-estate.analysis-open .m3-side{display:grid!important;position:absolute;right:90px;top:145px;bottom:125px;width:320px;overflow:auto;z-index:5;padding:4px;overscroll-behavior:contain;scrollbar-width:thin}
:root[data-ui] .medrox-estate.analysis-open .m3-side>.card{background:#121923ed!important;border-color:#c3d0e133!important;color:#e9eef5!important;backdrop-filter:blur(26px)!important}
:root[data-ui] .medrox-estate .m3-side :is(.card-t,.hint,.flab,label){color:#b6c0cd!important}:root[data-ui] .medrox-estate .m3-side :is(.bd-r b,.bd-r span,h3){color:#e5ebf4!important}:root[data-ui] .medrox-estate .m3-side .seg{background:#202d3e!important}:root[data-ui] .medrox-estate .m3-side .seg button{color:#bec9d8!important}:root[data-ui] .medrox-estate .m3-side .seg button.on{background:#39506e!important;color:#fff!important}
:root[data-ui] .medrox-estate .m3l>div{background:#1d2837c9!important;opacity:1!important;color:#e7edf5!important;border-color:#cddbed66!important;font-size:12px!important;font-weight:400!important;padding:9px 15px!important;backdrop-filter:blur(12px)!important;box-shadow:0 8px 25px #0004!important}
:root[data-ui] .medrox-estate .m3l>div::after{background:#c5d4e994!important;height:16px}:root[data-ui] .medrox-estate .m3l>div::before{content:"";position:absolute;left:calc(50% - 4px);top:calc(100% + 13px);width:8px;height:8px;border-radius:50%;background:#edf2f8;box-shadow:0 0 0 5px #becfe530}
:root[data-ui] .medrox-estate .m3l.sel>div{border-color:#b4cdef!important;box-shadow:0 0 0 2px #6d9ddc38!important}:root[data-ui] .medrox-estate .m3l::after{background:#dbe3ed!important;box-shadow:0 0 0 5px #becfe525!important}:root[data-ui] .medrox-estate .m3l.m3f{display:none!important}
@media(max-width:1100px){:root[data-ui] .medrox-estate .m3-top{padding:35px 28px!important}.medrox-scene-brand{margin-bottom:25px;font-size:12px}:root[data-ui] .medrox-estate .m3-ttl h3{font-size:44px!important}.medrox-scene-nav{right:22px;top:28px;gap:4px}.medrox-scene-nav button{padding:9px 12px;font-size:11px}.medrox-scene-nav button svg{display:none}:root[data-ui] .medrox-estate .m3-reg{right:22px;top:80px}:root[data-ui] .medrox-estate .m3-bot{left:310px;right:82px}#medrox-zone-slot{left:25px;width:255px}}
@media(max-width:850px){.medrox-scene-nav{top:21px;right:18px}.medrox-scene-nav button{min-height:36px;padding:8px}.medrox-scene-brand{max-width:180px;font-size:11px}.medrox-scene-brand b{display:none}:root[data-ui] .medrox-estate .m3-top{padding:28px 22px!important}:root[data-ui] .medrox-estate .m3-ttl h3{font-size:38px!important}:root[data-ui] .medrox-estate .m3-reg{top:70px;max-width:320px}:root[data-ui] .medrox-estate .m3-reg button{padding:6px 7px;font-size:9px}:root[data-ui] .medrox-estate .m3-bot{left:290px;right:75px}:root[data-ui] .medrox-estate .m3-leg span{font-size:0!important;gap:4px}:root[data-ui] .medrox-estate .m3-leg b{font-size:10px}:root[data-ui] .medrox-estate .m3-time{gap:6px!important}:root[data-ui] .medrox-estate .m3-tk{display:none}:root[data-ui] .medrox-estate .m3-live{display:none}#medrox-zone-slot{left:21px;width:245px}:root[data-ui] .medrox-estate.analysis-open .m3-side{right:72px;top:125px;width:290px}.medrox-zone{padding:16px}}
@media print{.medrox-scene-nav,#medrox-zone-slot{display:none!important}:root[data-ui] .medrox-estate .m3-side{position:static!important;display:block!important}}
:root[data-ui] .medrox-estate .m3l span{color:#c3cedc!important}
:root[data-ui] .medrox-estate .m3l b{color:#e7edf5!important}:root[data-ui] .medrox-estate #m3-clock{color:#edf2f8!important}
/* Daylight is a complete scene appearance, including glass controls and labels. */
:root[data-ui="light"] .medrox-estate .m3-card{background:#dce7f3!important;border-color:#a7bdd44d!important}
:root[data-ui="light"] .medrox-estate .m3-ttl{color:#162b42}
:root[data-ui="light"] .medrox-estate .m3-ttl h3{color:#162b42!important;text-shadow:0 2px 24px #ffffff85}
:root[data-ui="light"] .medrox-estate .m3-ttl p,:root[data-ui="light"] .medrox-estate .m3-ttl>small{color:#354e66!important}
:root[data-ui="light"] .medrox-estate .medrox-scene-brand{color:#243f59}
:root[data-ui="light"] .medrox-estate .m3-ov::before{background:linear-gradient(180deg,#e9f1f9eb,#e9f1f900)}
:root[data-ui="light"] .medrox-estate .m3-ov::after{background:linear-gradient(0deg,#e9f1f9ed,#e9f1f900)}
:root[data-ui="light"] .medrox-estate .medrox-scene-nav button{background:#f5f9fdd9;border-color:#5d78965c;color:#263f59}
:root[data-ui="light"] .medrox-estate .medrox-scene-nav button.on{background:linear-gradient(110deg,#cadff6ee,#f0f6fcef);border-color:#42688fb0;color:#142f4c}
:root[data-ui="light"] .medrox-estate .medrox-scene-nav button:hover{background:#ffffffed}
:root[data-ui="light"] .medrox-estate :is(.m3-reg,.m3-view,.m3-time){background:#f5f9fddb!important;border-color:#6e88a44d!important}
:root[data-ui="light"] .medrox-estate :is(.m3-reg button,.m3-vb button,.m3-fls button){color:#354e66!important}
:root[data-ui="light"] .medrox-estate :is(.m3-reg button.on,.m3-vb button.on,.m3-fls button.on){background:#c4d9f0!important;color:#183653!important;box-shadow:inset 0 0 0 1px #809ebb66!important}
:root[data-ui="light"] .medrox-estate .m3-fls{border-color:#6e88a44d}
:root[data-ui="light"] .medrox-estate :is(.m3-live,.m3-tk){color:#3e566e!important;border-color:#6e88a44d!important}
:root[data-ui="light"] .medrox-estate #m3-clock{color:#193550!important}
:root[data-ui="light"] .medrox-estate .m3-leg>span{background:#f5f9fde8!important;color:#344b63!important;border-color:#6e88a44d!important}
:root[data-ui="light"] .medrox-estate .m3-leg b{color:#193550!important}
:root[data-ui="light"] .medrox-estate .medrox-zone{background:linear-gradient(160deg,#f8fbfdf2,#e2edf7ed);border-color:#6e88a478;backdrop-filter:blur(18px);color:#193550;box-shadow:0 15px 35px #17304a1a}
:root[data-ui="light"] .medrox-estate :is(.medrox-zone h4,.medrox-zone-eyebrow){color:#193550}
:root[data-ui="light"] .medrox-estate :is(.medrox-zone p,.medrox-zone dt){color:#3b536b}
:root[data-ui="light"] .medrox-estate .medrox-zone dl{border-color:#6e88a44d}
:root[data-ui="light"] .medrox-estate .medrox-zone-open{background:#c4d9f080;border-color:#6e88a478;color:#193550}
:root[data-ui="light"] .medrox-estate .m3l>div{background:#f5f9fdf0!important;color:#193550!important;border-color:#6e88a478!important;box-shadow:0 8px 25px #17304a20!important}
:root[data-ui="light"] .medrox-estate .m3l b{color:#193550!important}
:root[data-ui="light"] .medrox-estate .m3l span{color:#3b536b!important}
:root[data-ui="light"] .medrox-estate .m3l>div::after{background:#486c8f9e!important}
:root[data-ui="light"] .medrox-estate .m3l>div::before{background:#2c5379;box-shadow:0 0 0 5px #6889aa30}
:root[data-ui="light"] .medrox-estate.analysis-open .m3-side>.card{background:#f5f9fdf2!important;border-color:#6e88a478!important;color:#193550!important}
:root[data-ui="light"] .medrox-estate .m3-side :is(.card-t,.hint,.flab,label){color:#3b536b!important}
:root[data-ui="light"] .medrox-estate .m3-side :is(.bd-r b,.bd-r span,h3){color:#193550!important}
:root[data-ui="light"] .medrox-estate .m3-side .seg{background:#e1ebf4!important}
:root[data-ui="light"] .medrox-estate .m3-side .seg button{color:#3b536b!important}
:root[data-ui="light"] .medrox-estate .m3-side .seg button.on{background:#c4d9f0!important;color:#193550!important}
:root[data-ui] .medrox-estate .m3-card.full{border-radius:0!important;border:0!important}
.app:has(.m3-card.full) .main{visibility:hidden}
.app:has(.m3-card.full) .m3-card.full,.app:has(.m3-card.full) .medrox-estate.analysis-open .m3-side{visibility:visible}
/* Print the selected weekly scope at paper width, with unrestricted vertical pagination. */
@media print {
  html,body,.app,.main,.panel#view{height:auto!important;max-height:none!important;overflow:visible!important}
  .wt-card,.wt-card .ovx{width:100%!important;max-width:100%!important;min-width:0!important;overflow:visible!important;break-inside:auto!important}
  .wt{width:100%!important;min-width:0!important;max-width:100%!important;grid-template-columns:minmax(0,1.35fr) repeat(var(--nd),minmax(0,1fr))!important}
  .wt>*{min-width:0;break-inside:avoid}
  .wt-lab,.wt-hd.corner,.wt-site b,.wt-site small,.wt-grp span{position:static!important}
  .wt-lab{padding:5px;gap:4px;flex-wrap:wrap}
  .wt-lab div{flex:1;min-width:0}
  .wt-lab b,.wt-lab code,.wt-b b,.wt-b small,.wt-hm,.wt-tags .tag{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;overflow-wrap:anywhere;line-height:1.3}
  .wt-b{overflow:visible!important;padding:4px;min-width:0}
  .wt-b b,.wt-lab b{font-size:9px}
  .wt-b small,.wt-lab code,.wt-hm{font-size:8px}
  .wt-c{grid-template-columns:repeat(2,minmax(0,1fr));padding:3px;min-height:40px}
  .wt-hd{padding:5px}.wt-hd>b{font-size:10px}
  .wt-site,.wt-grp{break-after:avoid}
  .wt-lg{flex-wrap:wrap;break-inside:avoid}
}
/* Full room names and codes remain visible; row height follows wrapped content. */
.tl-lab{max-width:100%;box-sizing:border-box;gap:5px}
.tl-room,.ty-room:not(.ty-st){height:auto;min-height:68px}
.tl-room{min-height:max(68px,var(--rh))}
.tl-room>.tl-lab,.ty-room:not(.ty-st)>.tl-lab{display:grid;grid-template-columns:4px minmax(0,1fr) auto;grid-template-rows:auto auto;column-gap:8px;row-gap:3px;align-content:center;align-self:stretch;height:auto;padding:10px 10px 10px 16px;white-space:normal;overflow:visible}
.tl-room>.tl-lab>b,.ty-room:not(.ty-st)>.tl-lab>b{grid-column:2;grid-row:1;font-size:12px;line-height:1.4;min-width:0;white-space:normal;overflow-wrap:anywhere;overflow:visible;text-overflow:clip}
.tl-room>.tl-lab>code,.ty-room:not(.ty-st)>.tl-lab>code{grid-column:2;grid-row:2;font-size:11px;line-height:1.4;min-width:0;white-space:normal;overflow-wrap:anywhere;overflow:visible;text-overflow:clip;color:var(--ink-2)}
.tl-room>.tl-lab>.rdot,.ty-room:not(.ty-st)>.tl-lab>.rdot{grid-column:1;grid-row:1 / 3;height:auto;align-self:stretch}
.tl-room>.tl-lab>.bdg,.ty-room:not(.ty-st)>.tl-lab>.bdg{grid-column:3;grid-row:1 / 3;align-self:center}
.tl-g,.tl-gr.site .tl-g,.tl-gr.grp .tl-g{max-width:100%;box-sizing:border-box;height:auto;min-height:32px;padding-top:8px;padding-bottom:8px;white-space:normal}
.tl-g b{min-width:0;overflow-wrap:anywhere}
.tl-g small{flex-shrink:0}
.b{max-width:calc(100% - 2px);box-sizing:border-box}
.b span{display:block;max-width:100%;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.b span{text-transform:uppercase}
.kpis{gap:12px 18px;margin-bottom:18px}
.kpi .lab{font-size:11px;line-height:1.4;overflow-wrap:anywhere}
.kpi .num{font-size:30px;line-height:1.15;gap:6px;overflow-wrap:anywhere}
.kpi .num small{font-size:11px}
.kpi .sub{font-size:10.5px;line-height:1.45;overflow-wrap:anywhere}
/* Calendar-only contrast corrections; keep the upstream palette and occupancy scale. */
@media screen {
:root[data-ui="dark"] .bc-card{--ink-3:#BBC6E2;--ink-4:#BBC6E2}
:root[data-ui="dark"] .by{gap:16px;padding-top:12px}
:root[data-ui="dark"] .by-m{padding:12px;border:1px solid #3E4B70;border-radius:14px;background:#111834;min-width:0}
:root[data-ui="dark"] .by-mh{gap:6px;flex-wrap:wrap;margin-bottom:12px;color:#F2F5FE}
:root[data-ui="dark"] .by-mh b{font-size:15px}
:root[data-ui="dark"] .by-mh span{font-size:12px;color:#BBC6E2}
:root[data-ui="dark"] .by-g{gap:4px}
:root[data-ui="dark"] .by-g>span{font-size:11px;font-weight:500;color:#BBC6E2;padding-bottom:6px}
:root[data-ui="dark"] .by-d{font-size:13px;font-weight:600;color:#F2F5FE!important;background:color-mix(in srgb,var(--bg-d,var(--sunk)) 65%,#0D142A);border:1px solid #3E4B70}
:root[data-ui="dark"] .by-d.we{background:#1C2744;color:#CFD7ED!important;border-color:#3E4B70}
:root[data-ui="dark"] .by-d.hol{background:color-mix(in srgb,var(--hol) 16%,#111834);color:#FFBBA8!important}
:root[data-ui="dark"] .by-d:hover{border-color:#BBC6E2;transform:none}
:root[data-ui="dark"] .by-d:focus-visible,:root[data-ui="dark"] .by-mh:focus-visible{outline:2px solid #5EC8E4;outline-offset:2px}
:root[data-ui="dark"] .bc-h,:root[data-ui="dark"] .bc-h.we{color:#BBC6E2;font-size:12px}
:root[data-ui="dark"] .bc-d b{color:#F2F5FE;font-weight:500}
:root[data-ui="dark"] .bc-c.td .bc-d b{color:var(--raised)}
:root[data-ui="dark"] .bc-lg .sc i{background:color-mix(in srgb,var(--dot) var(--medrox-occupancy,20%),#0D142A)!important}
:root[data-ui="dark"] .bc-lg .sc i:nth-child(1){--medrox-occupancy:12.74%}
:root[data-ui="dark"] .bc-lg .sc i:nth-child(2){--medrox-occupancy:27.56%}
:root[data-ui="dark"] .bc-lg .sc i:nth-child(3){--medrox-occupancy:42.38%}
:root[data-ui="dark"] .bc-lg .sc i:nth-child(4){--medrox-occupancy:57.2%}
}

/* Operating calendar: a quieter frame, clear day hierarchy and consistent surfaces. */
@media screen {
.bc-card{border-radius:20px;border:1px solid var(--line);box-shadow:0 8px 28px rgba(0,0,0,.04)}
.bc-top{padding:20px 20px 14px;gap:10px;background:var(--surface)}
.bc-mon{font-size:26px;font-weight:500;letter-spacing:-.035em}
.bc-mon small{font-size:11px;line-height:1.5;margin-top:5px}
.bc-top .seg{padding:3px;border-radius:12px}.bc-top .btn{border-radius:12px}
.bc-layers{padding:4px 20px 16px;background:var(--surface);gap:8px}
.bc-grid{grid-template-columns:34px repeat(7,minmax(0,1fr))}
.bc-h{padding:12px 10px;font-size:10px;letter-spacing:.08em}
.bc-c{padding:12px 10px;min-height:142px;gap:6px;transition:background .15s,box-shadow .15s}
.bc-c:hover{box-shadow:inset 0 0 0 1px var(--line-2)}
.bc-c.sel{box-shadow:inset 0 0 0 2px var(--dot)}
.bc-d{min-height:30px;margin-bottom:3px}.bc-d b{font-size:19px;font-weight:500}
.bc-c.td .bc-d b{width:30px;height:30px;margin:0;border-radius:10px;background:var(--dot);color:#071723!important;font-size:15px;font-weight:700}
.bc-c.out .bc-d{opacity:.45}
.bc-bar{margin-left:-10px;margin-right:-11px;height:22px;font-size:11px}
.bc-bar.s{margin-left:0}.bc-bar.e{margin-right:0}
.bc-gap{height:22px}.bc-occ{height:6px;border-radius:6px}.bc-bt{gap:7px;padding-top:8px}
.bc-ft{flex-wrap:wrap;gap:4px 8px;line-height:1.4}.bc-lg{padding:16px 20px;border-top:1px solid var(--line-soft);font-size:11px}
.bc-side>.card{border-radius:18px}.bc-st>div{padding:12px;border:1px solid var(--line-soft);border-radius:12px}
.by{gap:14px;padding:16px 20px 20px;grid-template-columns:repeat(4,minmax(0,1fr));background:var(--surface)}
.by-m,:root[data-ui="dark"] .by-m{padding:14px;border:1px solid var(--line);border-radius:16px;background:var(--raised);min-width:0}
.by-mh,:root[data-ui="dark"] .by-mh{align-items:center;gap:8px;margin-bottom:14px;min-height:30px}
.by-mh b,:root[data-ui="dark"] .by-mh b{font-size:15px;font-weight:600}
.by-mh span,:root[data-ui="dark"] .by-mh span{font-size:10px;padding:4px 6px;background:var(--surface);border-radius:6px;color:var(--ink-2)}
.by-g,:root[data-ui="dark"] .by-g{gap:4px}
.by-g>span,:root[data-ui="dark"] .by-g>span{font-size:10px;font-weight:500;color:var(--ink-2);padding-bottom:7px}
.by-d,:root[data-ui="dark"] .by-d{font-size:11px;border-radius:7px;min-height:26px;transition:box-shadow .15s;background:var(--bg-d,var(--sunk));color:var(--ink);border:1px solid transparent}
:root[data-ui="dark"] .by-d{background:color-mix(in srgb,var(--bg-d,var(--sunk)) 65%,#0D142A);border-color:var(--line)}
.by-d:hover,:root[data-ui="dark"] .by-d:hover{transform:none;box-shadow:inset 0 0 0 1px var(--ink-2)}
.by-d.td,:root[data-ui="dark"] .by-d.td{outline:2px solid var(--dot);outline-offset:1px;font-weight:800}
.by-d:focus-visible,.by-mh:focus-visible{outline:2px solid var(--dot);outline-offset:2px}
@media(max-width:1200px){.by{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:760px){.bc-top{padding:14px}.bc-layers{padding:0 14px 12px}.bc-grid{grid-template-columns:1fr}.bc-c{min-height:0;padding:12px 14px}.by{grid-template-columns:repeat(2,minmax(0,1fr));padding:12px;gap:10px}.by-m,:root[data-ui="dark"] .by-m{padding:10px}.by-mh{flex-wrap:wrap}}
@media(max-width:420px){.by{grid-template-columns:1fr}}
@media(prefers-reduced-motion:reduce){.bc-c,.by-d{transition:none}}
}
/* Vzhled Statistik (astra) pro obsah rozpisu na obrazovce: barvy z tokenů Statistik, skleněné karty,
   indigové volby a tabulky s mřížkou. Tisk, 3D model a barvy oborů zůstávají beze změny. */
@media screen{
:root[data-ui="light"]{--surface:rgba(255,255,255,.42);--raised:#f1f5f7;--sunk:rgba(29,47,59,.06);--line:rgba(21,52,79,.18);--line-soft:rgba(21,52,79,.12);--line-2:rgba(21,52,79,.28);--ink:#0f2233;--ink-2:#1c2f40;--ink-3:#37454f;--ink-4:#3d4b56;--pill:#3f51b5;--pill-fg:#fff;--dot:#3f51b5;--ok:#17592a;--warn:#7a3300;--bad:#8f120b;--medrox-card:rgba(255,255,255,.52);--medrox-edge:inset 0 0 0 1px rgba(255,255,255,.55),0 1px 2px rgba(21,52,79,.07);--medrox-tint:rgba(255,255,255,.38);--medrox-field:rgba(255,255,255,.62)}
:root[data-ui="dark"]{--surface:rgba(192,209,242,.06);--raised:#141f48;--sunk:rgba(192,209,242,.08);--line:rgba(184,206,241,.16);--line-soft:rgba(184,206,241,.11);--line-2:rgba(184,206,241,.28);--ink:#f2f5ff;--ink-2:#dce6fc;--ink-3:#cad5ea;--ink-4:#b9c5df;--pill:#3f51b5;--pill-fg:#fff;--dot:#7d8fe8;--ok:#7fe0a3;--warn:#ffcf8f;--medrox-card:rgba(192,209,242,.04);--medrox-edge:inset 0 0 0 1px rgba(184,206,241,.2);--medrox-tint:rgba(192,209,242,.05);--medrox-field:rgba(192,209,242,.08)}
body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,sans-serif;font-variant-numeric:tabular-nums;letter-spacing:-.005em;-webkit-font-smoothing:antialiased}
.card:not(.m3-grid *):not(.m3-card){border:0;border-radius:14px;background:var(--medrox-card);box-shadow:var(--medrox-edge)}
.card-h h2,.card>h2{font-size:15px;font-weight:600;letter-spacing:-.01em;color:var(--ink)}
.btn:not(.m3-grid *){height:34px;min-height:34px;border-radius:8px;border-color:var(--line);background:var(--medrox-field);color:var(--ink);font-size:12px;font-weight:500}
.btn.sm:not(.m3-grid *){height:32px;min-height:32px}
.btn:not(.m3-grid *):hover{border-color:var(--line-2)}
.btn.pri:not(.m3-grid *){background:var(--pill);border-color:var(--pill);color:var(--pill-fg)}
.icon-btn:not(.m3-grid *){width:34px;height:34px;border-radius:8px;border-color:var(--line);background:var(--medrox-field);color:var(--ink)}
.seg:not(.m3-grid *){border-radius:8px;background:var(--medrox-field);border-color:var(--line)}
.seg:not(.m3-grid *) button{border-radius:6px;color:var(--ink-2);font-size:12px;font-weight:500}
.seg:not(.m3-grid *) button.on{background:var(--pill);color:var(--pill-fg);box-shadow:none}
.chip:not(.m3-grid *){border-radius:6px;border-color:var(--line);background:var(--medrox-field);color:var(--ink-2)}
input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea{border-radius:8px}
.tb th,.tb td{border:1px solid var(--line-soft)}
.tb thead th{background:var(--medrox-tint);color:var(--ink-2);font-size:11px;font-weight:600}
.tb tbody th{color:var(--ink);font-weight:600}
.kpi:not(.m3-grid *){padding:14px 16px;border-radius:14px;background:var(--medrox-card);box-shadow:var(--medrox-edge)}
.kpi .lab{color:var(--ink);font-size:13px;font-weight:600}
.wt-card{border-radius:14px}
.wt-top{padding:14px 18px}
.wt-ttl{font-size:16px;font-weight:600;letter-spacing:-.01em;color:var(--ink)}
.wt-ttl small{color:var(--ink-3);font-weight:400}
.wt-hd{background:var(--medrox-tint)}
.wt-hd.td{background:color-mix(in srgb,var(--dot) 12%,transparent);box-shadow:inset 0 3px 0 var(--dot)}
.wt-hd>b{font-size:13px}
.wt-site{background:var(--medrox-tint)}
.wt-site b{font-size:13px;color:var(--ink)}
.wt-grp{color:var(--ink-3);font-size:10.5px}
.wt-lab b{font-weight:600;font-size:12px;color:var(--ink)}
.wt-c:hover{background:var(--sunk)}
.wt-c.td{background:color-mix(in srgb,var(--dot) 6%,transparent)}
.wt-b.free{border-color:var(--line-2);color:var(--ink-3)}
.wt-lg{color:var(--ink-2)}
}
</style>`;
  const head = sourceHtml.slice(0, start).replace('<title>Rozpis operativy KNL</title>', '<title>Rozpis operativy · pracovní návrh</title>').replace(/<link\b[^>]*>/gi, '').replace(/<meta\b[^>]*http-equiv=["']?Content-Security-Policy[\s\S]*?>/gi, '');
  // CSP is first in head, before the document's inline styling or script.
  const html = head.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}">`)
    + style + '<script>' + bridge.replace(/<link\b[^>]*>/gi, '') + '</script>' + sourceHtml.slice(end + '</script>'.length);
  if (!dialogTheme) return html;
  return html
    .replace(/class="(dw|board|mo|cmd|dpk|cpop(?: hpop)?|pop(?: rolep)?)"(?= (?:role="dialog"|hidden))/g,
      (_, classes: string) => {
        const layout = classes === 'dw' ? ' app-dialog-side-sheet' : classes === 'board' ? ' app-dialog-fullscreen' : '';
        return `class="${classes} app-dialog-surface${layout}"`;
      })
    .replace(/class="(dw-scrim|mo-scrim)"/g, 'class="$1 app-dialog-backdrop"')
    .replace('</head>', () => `<style>${dialogTheme}</style></head>`);
}

export const buildOperativityFrameHtml = buildOperativityFrame;
