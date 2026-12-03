// Progression gardée sur l'appareil : node --test tests/progres.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { cle, cleRecord, charger, enregistrerManche, sauver, reprendreAnciennes, anciennesCles, versPartage } from '../monde-a-la-craie/js/progres.js';

function memoire() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)),
    get length() { return m.size; }, key: i => [...m.keys()][i] ?? null };
}
const casse = { getItem() { throw new Error('bloqué'); }, setItem() { throw new Error('bloqué'); } };

test('un prénom par clé', () => {
  assert.equal(cle(null), 'monde-a-la-craie.v1');
  assert.notEqual(cle('Lou'), cle('Joshua'));
  assert.notEqual(cle('Lou'), cle(null));
});

test('sauver puis charger rend le même état, rangé sous le prénom', () => {
  const s = memoire();
  const e = charger('Joshua', s);
  e.connus.add('FR'); e.langue = 'en';
  sauver('Joshua', e, s);
  const r = charger('Joshua', s);
  assert.ok(r.connus.has('FR'));
  assert.equal(r.langue, 'en');
  assert.equal(charger('Lou', s).connus.size, 0);
});

test('JSON abîmé : état vide, sans exception', () => {
  const s = memoire(); s.setItem(cle(null), '{pas du json');
  const e = charger(null, s);
  assert.equal(e.connus.size, 0);
  assert.equal(e.langue, null);
});

test('le son ne vit plus dans la progression : une vieille sauvegarde « son coupé » est ignorée', () => {
  const s = memoire(); s.setItem(cle(null), JSON.stringify({ connus: ['FR'], voix: false, son: false }));
  const e = charger(null, s);
  assert.ok(e.connus.has('FR'));
  assert.ok(!('voix' in e) && !('son' in e));
  sauver(null, e, s);
  const brut = JSON.parse(s.getItem(cle(null)));
  assert.ok(!('voix' in brut) && !('son' in brut), 'la sauvegarde réécrite ne les garde plus');
});

test('stockage qui lève une exception : état vide, sauver ne lève pas', () => {
  const e = charger(null, casse);
  assert.equal(e.connus.size, 0);
  assert.doesNotThrow(() => sauver(null, e, casse));
});

test('pas de stockage du tout : état vide', () => {
  assert.equal(charger(null, undefined).connus.size, 0);
});

test('enregistrerManche : connu ajouté si réussi du premier coup, retiré après un raté', () => {
  const e = charger(null, memoire());
  e.connus.add('ES');
  enregistrerManche(e, 'europe', new Map([['FR', true], ['ES', false]]), 40);
  assert.ok(e.connus.has('FR'));
  assert.ok(!e.connus.has('ES'));
});

test('enregistrerManche : record seulement si meilleur temps', () => {
  const e = charger(null, memoire());
  assert.deepEqual(enregistrerManche(e, 'europe', new Map(), 50), { record: true });
  assert.deepEqual(enregistrerManche(e, 'europe', new Map(), 60), { record: false });
  assert.equal(e.meilleurs.europe, 50);
  assert.deepEqual(enregistrerManche(e, 'europe', new Map(), 45.5), { record: true });
  assert.equal(e.meilleurs.europe, 45.5);
});

test("la langue choisie est gardée (sinon : celle de l'appareil)", () => {
  const s = memoire();
  assert.equal(charger(null, s).langue, null);
  const e = charger(null, s); e.langue = 'en'; sauver(null, e, s);
  assert.equal(charger(null, s).langue, 'en');
  s.setItem(cle(null), JSON.stringify({ langue: 'klingon' }));
  assert.equal(charger(null, s).langue, null);
});

test('un meilleur temps par niveau ; les anciens temps (sans niveau) sont ceux du Difficile', () => {
  assert.equal(cleRecord('europe', 'difficile'), 'europe');
  assert.equal(cleRecord('europe', 'facile'), 'europe-facile');
  const s = memoire();
  s.setItem('monde-a-la-craie.v1', JSON.stringify({ connus: [], meilleurs: { europe: 50 } }));
  const e = charger(null, s);
  assert.equal(enregistrerManche(e, 'europe', new Map(), 60, 'facile').record, true);
  assert.equal(enregistrerManche(e, 'europe', new Map(), 60, 'difficile').record, false);
  assert.deepEqual(e.meilleurs, { europe: 50, 'europe-facile': 60 });
});

test('le niveau choisi est gardé pour chaque continent', () => {
  const s = memoire();
  const e = charger('Léa', s);
  assert.deepEqual(e.niveaux, {});
  e.niveaux.europe = 'difficile'; e.niveaux.afrique = 'expert';
  sauver('Léa', e, s);
  assert.deepEqual(charger('Léa', s).niveaux, { europe: 'difficile' });
});

// Ludiworld ne donne plus le prénom (3 décembre 2026) : la progression rangée sous un prénom est reprise sans rien perdre.
const ancienne = (connus, plus = {}) => JSON.stringify(Object.assign({ connus, meilleurs: {}, niveaux: {}, langue: null,
  voyage: { etapes: [], intro: true, fini: false, annonces: [] }, medailles: {} }, plus));

test("sans prénom : un seul enfant rangé sous son prénom, sa progression est reprise et gardée sans prénom", () => {
  const s = memoire();
  s.setItem(cle('Petit Loup'), ancienne(['FR', 'DE', 'IT', 'ES'], { niveaux: { europe: 'moyen' }, langue: 'en', medailles: { 'europe-facile': 'or' } }));
  s.setItem('monde-a-la-craie.lecture', 'toucher');   // un réglage du jeu : pas une progression
  assert.deepEqual(anciennesCles(s), [cle('Petit Loup')]);
  const e = charger(null, s);
  assert.equal(e.connus.size, 0);
  assert.equal(reprendreAnciennes(e, s), 1);
  assert.deepEqual([...e.connus].sort(), ['DE', 'ES', 'FR', 'IT']);
  assert.deepEqual(e.niveaux, { europe: 'moyen' });
  assert.equal(e.langue, 'en');
  assert.deepEqual(e.medailles, { 'europe-facile': 'or' });
  assert.equal(e.voyage.intro, true);
  const r = charger(null, s);
  assert.equal(r.connus.size, 4, 'gardée sous la clé sans prénom');
  assert.ok(s.getItem(cle('Petit Loup')), "l'ancienne clé reste sur l'appareil");
  assert.deepEqual(versPartage(r).connus.sort(), ['DE', 'ES', 'FR', 'IT'], 'ce qui part vers Ludiworld la contient');
});

test("sans prénom : une progression reprise ne l'est qu'une fois (un pays raté ensuite ne revient pas)", () => {
  const s = memoire();
  s.setItem(cle('Lou'), ancienne(['FR', 'DE']));
  const e = charger(null, s);
  reprendreAnciennes(e, s);
  enregistrerManche(e, 'europe', new Map([['FR', false]]), 40);
  sauver(null, e, s);
  const r = charger(null, s);
  assert.equal(reprendreAnciennes(r, s), 0);
  assert.deepEqual([...r.connus], ['DE']);
});

test("sans prénom : une ancienne progression qui change encore (vieille version du jeu en cache) est reprise à nouveau", () => {
  const s = memoire();
  s.setItem(cle('Lou'), ancienne(['FR']));
  reprendreAnciennes(charger(null, s), s);
  s.setItem(cle('Lou'), ancienne(['FR', 'PT']));
  const e = charger(null, s);
  assert.equal(reprendreAnciennes(e, s), 1);
  assert.deepEqual([...e.connus].sort(), ['FR', 'PT']);
});

test("sans prénom : plusieurs enfants rangés sur l'appareil, leurs progressions s'additionnent (personne ne perd rien)", () => {
  const s = memoire();
  s.setItem(cle('Lou'), ancienne(['FR', 'DE'], { meilleurs: { europe: 50 }, medailles: { 'europe-facile': 'bronze' },
    voyage: { etapes: ['europe'], intro: true, fini: false, annonces: ['europe-facile'] } }));
  s.setItem(cle('Zoé'), ancienne(['DE', 'MA'], { meilleurs: { europe: 42, afrique: 70 }, medailles: { 'europe-facile': 'or', 'afrique-facile': 'argent' },
    voyage: { etapes: ['afrique'], intro: true, fini: false, annonces: [] }, niveaux: { europe: 'difficile' } }));
  s.setItem(cle(null), ancienne(['JP'], { niveaux: { europe: 'facile' } }));   // déjà une progression sans prénom (ouvert seul)
  const e = charger(null, s);
  assert.equal(reprendreAnciennes(e, s), 2);
  assert.deepEqual([...e.connus].sort(), ['DE', 'FR', 'JP', 'MA']);
  assert.deepEqual(e.meilleurs, { europe: 42, afrique: 70 }, 'le meilleur temps reste');
  assert.deepEqual(e.medailles, { 'europe-facile': 'or', 'afrique-facile': 'argent' }, 'la meilleure médaille reste');
  assert.deepEqual(e.voyage.etapes.sort(), ['afrique', 'europe'], "les tampons s'additionnent");
  assert.deepEqual(e.niveaux, { europe: 'facile' }, "le niveau déjà choisi sur l'appareil reste");
});

test("sans prénom : rien à reprendre, ancienne progression abîmée ou stockage bloqué : pas d'exception", () => {
  const s = memoire();
  const e = charger(null, s);
  assert.equal(reprendreAnciennes(e, s), 0);
  assert.equal(s.getItem('monde-a-la-craie.reprises'), null, 'rien écrit pour rien');
  s.setItem(cle('Lou'), '{pas du json');
  assert.equal(reprendreAnciennes(e, s), 0);
  assert.equal(e.connus.size, 0);
  const casseTout = { getItem() { throw new Error('bloqué'); }, setItem() { throw new Error('bloqué'); }, get length() { throw new Error('bloqué'); }, key() { throw new Error('bloqué'); } };
  assert.equal(reprendreAnciennes(charger(null, casseTout), casseTout), 0);
  assert.equal(reprendreAnciennes(charger(null, undefined), undefined), 0);
});
