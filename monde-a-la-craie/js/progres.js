// La progression, gardée sur l'appareil, sous une seule clé (monde-a-la-craie.v1).
// Jusqu'au 3 décembre 2026, Ludiworld donnait le prénom de l'enfant et la progression était rangée sous lui
// (monde-a-la-craie.v1.<prénom>). Ludiworld ne le donne plus, et le jeu ne s'en sert plus : il reprend ces anciennes
// progressions dans la sienne (reprendreAnciennes), sans en rien perdre.

import { NIVEAUX } from './niveaux.js';
import { MEDAILLES, meilleure, cleEpreuve } from './regles.js';

const BASE = 'monde-a-la-craie.v1';

export function cle(joueur) {
  return joueur ? BASE + '.' + encodeURIComponent(joueur) : BASE;
}
// Les progressions déjà reprises : { clé : empreinte de ce qu'elle contenait }. Une ancienne progression qui change encore
// (une vieille version du jeu, encore en cache, qui joue une dernière fois sous le prénom) est reprise à nouveau.
const REPRISES = 'monde-a-la-craie.reprises';

function etatVide() {
  // langue null : celle de l'appareil. niveaux : le dernier niveau choisi pour chaque zone.
  // voyage : le tour du monde de Nina (étapes gagnées dans l'ordre, intro vue, tour fait). Rien ne s'y enlève.
  // Le son (musique, bruitages, voix) n'est plus ici : Ludiworld le règle pour toute la maison (js/reglage-son.js).
  // medailles : la meilleure médaille de chaque épreuve, { 'europe-facile': 'or', … }. Rien ne s'y enlève.
  return { connus: new Set(), meilleurs: {}, niveaux: {}, langue: null, voyage: voyageVide(), medailles: {} };
}
// annonces : les épreuves dont le moment « l'épreuve est prête » a été montré ('europe-facile', …), ADR-008.
const voyageVide = () => ({ etapes: [], intro: false, fini: false, annonces: [] });
const ZONES_VOYAGE = ['europe', 'afrique', 'asie', 'amerique-nord', 'amerique-sud', 'oceanie'];

// Ajoute un voyage gardé à celui-ci : les étapes s'additionnent, intro et fin ne s'effacent pas.
function fusionnerVoyage(v, d) {
  if (!d || typeof d !== 'object') return;
  if (Array.isArray(d.etapes)) for (const z of d.etapes) if (ZONES_VOYAGE.includes(z) && !v.etapes.includes(z)) v.etapes.push(z);
  if (d.intro === true) v.intro = true;
  if (d.fini === true) v.fini = true;
  if (Array.isArray(d.annonces)) for (const k of d.annonces) if (typeof k === 'string' && /^[a-z-]+-(facile|moyen|difficile)$/.test(k) && !v.annonces.includes(k)) v.annonces.push(k);
}

function stockageParDefaut() {
  try { return globalThis.localStorage; } catch { return undefined; }
}

// Ajoute des médailles gardées à celles-ci : la meilleure de chaque épreuve reste.
function fusionnerMedailles(m, d) {
  if (!d || typeof d !== 'object') return;
  for (const [k, v] of Object.entries(d)) if (/^[a-z-]+-(facile|moyen|difficile)$/.test(k) && MEDAILLES.includes(v)) m[k] = meilleure(m[k], v);
}

// Stockage absent, bloqué ou abîmé : on repart de zéro, sans erreur.
export function charger(joueur, stockage = stockageParDefaut()) {
  const e = etatVide();
  try {
    const brut = stockage && stockage.getItem(cle(joueur));
    if (!brut) return e;
    appliquer(e, JSON.parse(brut));
  } catch { /* stockage illisible : progression vide */ }
  return e;
}

// Lit des données gardées (en les vérifiant) dans l'état. Ce qui manque ou est abîmé garde sa valeur.
function appliquer(e, d) {
  if (Array.isArray(d.connus)) e.connus = new Set(d.connus.filter(c => typeof c === 'string'));
  if (d.meilleurs && typeof d.meilleurs === 'object') {
    e.meilleurs = {};
    for (const [z, t] of Object.entries(d.meilleurs)) if (typeof t === 'number' && t > 0) e.meilleurs[z] = t;
  }
  if (d.niveaux && typeof d.niveaux === 'object') {
    e.niveaux = {};
    for (const [z, n] of Object.entries(d.niveaux)) if (NIVEAUX.includes(n)) e.niveaux[z] = n;
  }
  // voix et son d'une vieille sauvegarde : ignorés (un jeu ne reste jamais muet à cause d'eux).
  if (d.langue === 'fr' || d.langue === 'en') e.langue = d.langue;
  fusionnerVoyage(e.voyage, d.voyage);
  fusionnerMedailles(e.medailles, d.medailles);
  return e;
}

// Ce que Ludiworld garde dans le compte du parent : la progression, pas les réglages de l'appareil (langue).
export function versPartage(etat) {
  return { connus: [...etat.connus], meilleurs: etat.meilleurs, niveaux: etat.niveaux, voyage: etat.voyage, medailles: etat.medailles };
}
// Une progression venue d'un autre appareil remplace celle-ci, sauf les réglages de l'appareil.
// Le voyage et les médailles, eux, s'additionnent : un tampon ou une médaille gagnés ici ou là-bas restent gagnés.
export function depuisPartage(etat, d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.connus)) return false;
  appliquer(etat, { connus: d.connus, meilleurs: d.meilleurs, niveaux: d.niveaux, voyage: d.voyage, medailles: d.medailles });
  return true;
}

// Un meilleur temps par zone et par niveau. Les temps d'avant les niveaux (clé « europe ») sont ceux du Difficile.
export function cleRecord(zone, niveau) { return niveau === 'difficile' ? zone : zone + '-' + niveau; }

// resultats : Map code -> vrai si trouvé du premier coup. temps : secondes de la manche.
export function enregistrerManche(etat, zone, resultats, temps, niveau = 'difficile') {
  for (const [code, ok] of resultats) {
    if (ok) etat.connus.add(code); else etat.connus.delete(code);
  }
  const k = cleRecord(zone, niveau), avant = etat.meilleurs[k];
  const record = !(avant <= temps);
  if (record) etat.meilleurs[k] = temps;
  return { record };
}

// Une épreuve finie : les pays trouvés du premier coup sont connus, les autres ne le sont plus (comme une manche),
// et la médaille est gardée si elle est meilleure. Rend la médaille et vrai si c'est une médaille neuve (ou meilleure).
export function enregistrerEpreuve(etat, zone, niveau, resultats, medaille) {
  for (const [code, ok] of resultats) { if (ok) etat.connus.add(code); else etat.connus.delete(code); }
  const k = cleEpreuve(zone, niveau), avant = etat.medailles[k];
  etat.medailles[k] = meilleure(avant, medaille);
  return { medaille, avant: avant || null, mieux: etat.medailles[k] !== avant };
}

function ecrire(joueur, etat, stockage) {
  stockage.setItem(cle(joueur), JSON.stringify({
    connus: [...etat.connus], meilleurs: etat.meilleurs, niveaux: etat.niveaux, langue: etat.langue,
    voyage: etat.voyage, medailles: etat.medailles,
  }));
}

export function sauver(joueur, etat, stockage = stockageParDefaut()) {
  try { if (stockage) ecrire(joueur, etat, stockage); } catch { /* stockage plein ou bloqué : tant pis, le jeu continue */ }
}

// Ajoute une progression gardée à celle-ci, sans rien perdre ni de l'une ni de l'autre : les pays connus s'additionnent,
// le meilleur temps et la meilleure médaille restent, le voyage s'additionne ; un niveau choisi ou une langue déjà là restent.
function ajouter(e, d) {
  if (!d || typeof d !== 'object') return false;
  const a = appliquer(etatVide(), d);
  for (const c of a.connus) e.connus.add(c);
  for (const [k, t] of Object.entries(a.meilleurs)) if (!(e.meilleurs[k] <= t)) e.meilleurs[k] = t;
  for (const [z, n] of Object.entries(a.niveaux)) if (!(z in e.niveaux)) e.niveaux[z] = n;
  if (!e.langue && a.langue) e.langue = a.langue;
  fusionnerVoyage(e.voyage, a.voyage);
  fusionnerMedailles(e.medailles, a.medailles);
  return true;
}

// Les progressions rangées sous un prénom sur cet appareil (avant le 3 décembre 2026), dans un ordre fixe.
export function anciennesCles(stockage = stockageParDefaut()) {
  const cles = [];
  try {
    for (let i = 0; stockage && i < stockage.length; i++) {
      const k = stockage.key(i);
      if (typeof k === 'string' && k.startsWith(BASE + '.')) cles.push(k);
    }
  } catch { /* stockage bloqué */ }
  return cles.sort();
}

// Petite empreinte d'un texte (FNV-1a) : savoir si une ancienne progression a changé depuis qu'on l'a reprise.
function empreinte(texte) {
  let h = 0x811c9dc5;
  for (let i = 0; i < texte.length; i++) { h ^= texte.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return texte.length + '-' + (h >>> 0).toString(16);
}

// Reprend dans etat les progressions rangées sous un prénom, puis garde le tout sous la clé sans prénom.
// Une seule : c'est celle de l'enfant, reprise telle quelle. Plusieurs (deux enfants, ou un pseudo changé) : elles
// s'additionnent, pour que personne ne perde un pays, une médaille ou un tampon. Les anciennes clés restent sur l'appareil.
// Rend le nombre de progressions reprises (0 : rien de neuf).
export function reprendreAnciennes(etat, stockage = stockageParDefaut()) {
  let n = 0, change = false;
  try {
    if (!stockage) return 0;
    let vues = {};
    try { vues = JSON.parse(stockage.getItem(REPRISES) || '{}') || {}; } catch { vues = {}; }
    if (typeof vues !== 'object' || Array.isArray(vues)) vues = {};
    for (const k of anciennesCles(stockage)) {
      const brut = stockage.getItem(k);
      if (!brut || vues[k] === empreinte(brut)) continue;
      let d = null;
      try { d = JSON.parse(brut); } catch { /* abîmée : rien à reprendre */ }
      if (ajouter(etat, d)) n++;
      vues[k] = empreinte(brut); change = true;
    }
    if (n) ecrire(null, etat, stockage);   // la progression d'abord : si elle ne s'écrit pas, on reprendra la prochaine fois
    if (change) stockage.setItem(REPRISES, JSON.stringify(vues));
  } catch { /* stockage plein ou bloqué : le jeu continue avec ce qu'il a repris */ }
  return n;
}
