import { LocalizedFunction } from '../helpers/localized-function.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

const source = readFileSync(new URL('../../lib/operativity-frame.ts', import.meta.url), 'utf8');
const extension = source.slice(source.indexOf('const medroxModelAssets=m3Assets;'), source.indexOf('// Keep visible labels legible'));
function modelPresentation({ floor = 'all', skin = 'glass', light = false } = {}) {
  const names = ['floor', 'hall', 'slab', 'slabT', 'post', 'glass', 'shaft', 'slabE', 'shaftE', 'frameN', 'topN'];
  const mat = Object.fromEntries(names.map(n => [n, new THREE.MeshStandardMaterial()]));
  const M3 = { light, renderer: {}, G: { mat, tex: { radial: new THREE.Texture() }, geo: { plane: new THREE.PlaneGeometry(), box: new THREE.BoxGeometry(), boxE: new THREE.EdgesGeometry(new THREE.BoxGeometry()) } }, FH: 3.4 };
  const state = { mp: { floor, skin, ex: 1.2 } };
  const runtime = new LocalizedFunction('medroxTerrainDataURI', 'THREE', 'M3', 'S', 'm3Assets', 'm3Base', 'mpFloors', 'mpFloorIdx', extension + ';return {m3Assets,m3Base};')(
    '', THREE, M3, state, () => M3.G,
    () => { M3.scene = new THREE.Scene(); M3.base = new THREE.Group(); M3.scene.add(M3.base); },
    M => M.floors, M => Object.fromEntries(M.floors.map((f, i) => [f.lv, i])));
  return { runtime, M3 };
}
test('architectural envelope uses edited dimensions and floors without changing hospital model records', () => {
  const M = { W: 48, H: 28, floors: [{ lv: 0 }, { lv: 2 }], items: [{ id: 'room-a', room: 'real-id' }] };
  const before = JSON.stringify(M);
  for (const skin of ['glass', 'xray']) {
    const { runtime, M3 } = modelPresentation({ skin });
    runtime.m3Assets(); runtime.m3Base(M);
    assert.equal(JSON.stringify(M), before);
    const envelope = M3.base.getObjectByName('medrox-architectural-envelope');
    assert.ok(envelope?.children.length > 0);
    const glass = envelope.children.filter(x => x.material?.isMeshPhysicalMaterial);
    assert.equal(glass.length, 8);
    assert.ok(glass.every(x => x.material.opacity === (skin === 'glass' ? .3 : .025)));
    assert.equal(!!envelope.getObjectByName('exterior-roof'), skin === 'glass');
    assert.equal(M3.renderer.toneMapping, THREE.ACESFilmicToneMapping);
    assert.ok(envelope.children.every(x => !x.userData.id && !x.userData.room), 'Decoration cannot impersonate a selectable clinical room');
  }
});
test('isolating a floor excludes architecture from the floors above it', () => {
  const { runtime, M3 } = modelPresentation({ floor: '0' });
  runtime.m3Assets(); runtime.m3Base({ W: 24, H: 18, floors: [{ lv: 0 }, { lv: 1 }, { lv: 2 }], items: [] });
  const envelope = M3.base.getObjectByName('medrox-architectural-envelope');
  assert.equal(envelope.getObjectByName('exterior-roof'), undefined);
  assert.equal(envelope.children.filter(x => x.material?.isMeshPhysicalMaterial).length, 4);
});

test('daylight and night rebuild distinct backgrounds and architectural materials from the same model', () => {
  const M = { W: 24, H: 18, floors: [{ lv: 0 }, { lv: 1 }], items: [] };
  const scenes = [false, true].map(light => {
    const { runtime, M3 } = modelPresentation({ light });
    runtime.m3Assets(); runtime.m3Base(M);
    return M3;
  });
  assert.equal(scenes[0].scene.background.getHex(), 0x071326);
  assert.equal(scenes[1].scene.background.getHex(), 0xc1d3e8);
  assert.notEqual(scenes[0].G.mat.floor.color.getHex(), scenes[1].G.mat.floor.color.getHex());
  assert.notEqual(scenes[0].base.getObjectByName('exterior-roof').material.color.getHex(), scenes[1].base.getObjectByName('exterior-roof').material.color.getHex());
  assert.ok(!source.includes('function m3Theme(){const L=false;'), 'The original theme toggle must reach the 3D renderer');
});

test('floating room card follows the selected real room and escapes labels', () => {
  const code = source.slice(source.indexOf('function medroxZoneHTML('), source.indexOf('function medroxHighlight('));
  const state = { mp: { sel: 'two', t: 600 } };
  const room = { id: 'two', k: 'or', lv: 1, name: '<img onerror=x>' };
  const build = new LocalizedFunction('S', 'mpItem', 'ico', 'esc', 'mpTitle', 'mpFloorName', 'specName', 'hm', 'MST', 'mpCurName', code + ';return medroxZoneHTML;')(
    state, (M, id) => M.items.find(x => x.id === id), () => '', s => String(s).replaceAll('<', '&lt;').replaceAll('>', '&gt;'), it => it.name,
    (_, lv) => String(lv + 1) + '. NP', s => s, m => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'),
    { op: { n: 'Probíhá operace', c: '#0000ff' }, prep: { n: 'Příprava', c: '#eeaa22' }, off: { n: 'Mimo provoz', c: '#555' } }, () => 'Budova');
  const M = { items: [{ id: 'one', k: 'or', lv: 0, name: 'Sál 1' }, room] };
  const html = build(M, { one: { k: 'op' }, two: { k: 'prep', b: 625 } });
  assert.ok(html.includes('Vybraný prostor'));
  assert.ok(html.includes('&lt;img onerror=x&gt;'));
  assert.ok(!html.includes('<img onerror'));
  assert.ok(html.includes('#eeaa22'));
  assert.ok(html.includes('10:25'));
  state.mp.sel = null;
  assert.ok(build(M, { one: { k: 'op' } }).includes('Sál 1'));
});
