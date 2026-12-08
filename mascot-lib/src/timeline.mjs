/**
 * Deterministic multi-track timeline & scenario sequencer for MnemoMascots.
 * Supports simultaneous character tracks (V1, V2, V+...), timed FX overlay/weather clips,
 * procedural animated backdrops, continuous placement tweening, per-clip lip-sync speech bubbles,
 * JSON save/load, and JS snippet generation.
 *
 * @module mascot-lib/timeline
 */

import { MASCOTS } from './catalog.mjs';
import { clamp, easeOutBack, easeOutCubic, lerp } from './motion.mjs';
import { resolvePalette } from './palettes.mjs';
import { computeSceneShake, drawSceneBackgroundCropped, drawSceneFxClip } from './backgrounds.mjs';
import { drawStageProp } from './props.mjs';
import { normalizeMusicTrack } from './musicAudio.mjs';

const CLI_IDS = new Set(MASCOTS.filter((m) => m.family === 'cli').map((m) => m.id));
const HUMAN_IDS = new Set(MASCOTS.filter((m) => m.family === 'human').map((m) => m.id));

export const VIDEO_FORMATS = [
  { id: '16:9', label: '16:9 Paysage', previewW: 960, previewH: 540, exportW: 1280, exportH: 720 },
  { id: '9:16', label: '9:16 Short', previewW: 540, previewH: 960, exportW: 720, exportH: 1280 },
  { id: '1:1', label: '1:1 Carré', previewW: 720, previewH: 720, exportW: 1080, exportH: 1080 },
];

export const VIDEO_FORMAT_IDS = VIDEO_FORMATS.map((f) => f.id);

export function getVideoFormatMeta(formatId = '16:9') {
  return VIDEO_FORMATS.find((f) => f.id === formatId) ?? VIDEO_FORMATS[0];
}

export const SCENARIO_PRESETS = [
  {
    id: 'crash-to-ship',
    title: '🐛 Bug en Prod → Ship!',
    loop: true,
    background: 'terminal',
    tracks: [
      {
        id: 'v1',
        name: 'V1 · Krabo',
        clips: [
          {
            id: 'b1',
            start: 0,
            duration: 2.4,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'panicked',
            prop: 'laptopFire',
            theme: 'kawaii',
            entrance: 'drop',
            signText: '500!',
            caption: 'npm run prod… OUPS !',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1,
            offsetX: 0,
            offsetY: 0,
          },
          {
            id: 'b2',
            start: 2.4,
            duration: 2.3,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'thinking',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'TRACE',
            caption: 'Respire. Lis le stacktrace.',
            autoTalk: false,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 1,
            offsetX: -0.06,
            offsetY: 0,
          },
          {
            id: 'b3',
            start: 4.7,
            duration: 2.3,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'eureka',
            prop: 'bulb',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'FIX!',
            caption: 'Trouvé ! Une virgule manquante.',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1.04,
            offsetX: 0.05,
            offsetY: 0,
          },
          {
            id: 'b4',
            start: 7.0,
            duration: 2.6,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'celebrating',
            prop: 'confetti',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'SHIP!',
            caption: 'SHIPPED ! Zéro bug en prod !',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1.06,
            offsetX: 0,
            offsetY: 0,
          },
        ],
      },
    ],
    fxClips: [
      { id: 'fx1', start: 0, duration: 2.3, fx: 'fire' },
      { id: 'fx2', start: 7.0, duration: 2.5, fx: 'sparkles' },
    ],
    music: { trackId: 'arcade-loop', volume: 0.34, duckUnderVoice: true, muted: false },
  },
  {
    id: 'duo-krab-neko',
    title: '🦀 Duo : Krab vs Neko',
    loop: true,
    background: 'sky',
    tracks: [
      {
        id: 'v1',
        name: 'V1 · Neko',
        clips: [
          {
            id: 'd1',
            start: 0,
            duration: 2.8,
            mascot: 'neko',
            style: 'plush',
            expression: 'pleading',
            prop: 'heart',
            theme: 'kawaii',
            entrance: 'slideLeft',
            caption: 'On met du pastel partout ?',
            autoTalk: true,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.9,
            offsetX: -0.22,
            offsetY: 0.04,
          },
          {
            id: 'd1-wait',
            start: 2.8,
            duration: 2.6,
            mascot: 'neko',
            style: 'plush',
            expression: 'thinking',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.9,
            offsetX: -0.22,
            offsetY: 0.04,
          },
          {
            id: 'd2',
            start: 5.4,
            duration: 2.6,
            mascot: 'neko',
            style: 'manga',
            expression: 'shocked',
            prop: 'alarm',
            theme: 'paper',
            entrance: 'none',
            caption: 'Alerte mignonnerie !',
            autoTalk: true,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.92,
            offsetX: -0.22,
            offsetY: 0.04,
          },
          {
            id: 'd3',
            start: 8.0,
            duration: 2.6,
            mascot: 'neko',
            style: 'cartoon',
            expression: 'laughing',
            prop: 'confetti',
            theme: 'kawaii',
            entrance: 'pop',
            caption: 'OK équipe de choc !',
            autoTalk: true,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.92,
            offsetX: -0.2,
            offsetY: 0.04,
          },
          {
            id: 'd4-wait',
            start: 10.6,
            duration: 2.4,
            mascot: 'neko',
            style: 'cartoon',
            expression: 'happy',
            prop: 'heart',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.92,
            offsetX: -0.2,
            offsetY: 0.04,
          },
        ],
      },
      {
        id: 'v2',
        name: 'V2 · Krabo',
        clips: [
          {
            id: 'e1-wait',
            start: 1.2,
            duration: 1.6,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'bored',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'slideRight',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 0.92,
            offsetX: 0.22,
            offsetY: 0.05,
          },
          {
            id: 'e1',
            start: 2.8,
            duration: 2.6,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'angry',
            prop: 'sign',
            signText: 'NOPE!',
            theme: 'neon',
            entrance: 'none',
            caption: 'JAMAIS. Que des blocs !',
            autoTalk: true,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 0.92,
            offsetX: 0.22,
            offsetY: 0.05,
          },
          {
            id: 'e2',
            start: 5.4,
            duration: 5.2,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'smug',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 0.92,
            offsetX: 0.22,
            offsetY: 0.05,
          },
          {
            id: 'e3',
            start: 10.6,
            duration: 2.4,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'celebrating',
            prop: 'crown',
            theme: 'kawaii',
            entrance: 'pop',
            caption: 'Duo validé !',
            autoTalk: true,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 0.94,
            offsetX: 0.2,
            offsetY: 0.04,
          },
        ],
      },
    ],
    fxClips: [
      { id: 'fx-sun', start: 0, duration: 3.0, fx: 'sun', volume: 0.35 },
      { id: 'fx-sp', start: 8.0, duration: 2.6, fx: 'sparkles', volume: 0.45 },
    ],
    music: { trackId: 'jazz-walking', volume: 0.26, duckUnderVoice: true, muted: false },
  },
  {
    id: 'boom-incident',
    title: '💣 Bombe en Direct + Pluie',
    loop: true,
    background: 'night',
    tracks: [
      {
        id: 'v1',
        name: 'V1 · Bip',
        clips: [
          {
            id: 'm1',
            start: 0,
            duration: 2.2,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'presenting',
            prop: 'microphone',
            theme: 'violet',
            entrance: 'slideUp',
            caption: 'Mise en prod calme ce soir…',
            autoTalk: true,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.96,
            offsetX: -0.18,
            offsetY: 0.04,
          },
          {
            id: 'm2',
            start: 2.2,
            duration: 2.6,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'shocked',
            prop: 'none',
            theme: 'violet',
            entrance: 'pop',
            caption: 'QUOI ?! LA BASE A EXPLOSÉ !',
            autoTalk: true,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.96,
            offsetX: -0.18,
            offsetY: 0.04,
          },
          {
            id: 'm3-wait',
            start: 4.8,
            duration: 2.6,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'panicked',
            prop: 'none',
            theme: 'violet',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.96,
            offsetX: -0.16,
            offsetY: 0.04,
          },
          {
            id: 'm3',
            start: 7.4,
            duration: 2.6,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'facepalm',
            prop: 'none',
            theme: 'violet',
            entrance: 'none',
            caption: 'Il pleut sur mes logs…',
            autoTalk: true,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.96,
            offsetX: -0.14,
            offsetY: 0.04,
          },
          {
            id: 'm4-wait',
            start: 10.0,
            duration: 2.6,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'happy',
            prop: 'none',
            theme: 'violet',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.94,
            offsetX: -0.18,
            offsetY: 0.04,
          },
        ],
      },
      {
        id: 'v2',
        name: 'V2 · Glitchou',
        clips: [
          {
            id: 'g1-wait',
            start: 1.5,
            duration: 3.3,
            mascot: 'bogue',
            style: 'cartoon',
            expression: 'smug',
            prop: 'sign',
            signText: 'BOOM!',
            theme: 'neon',
            entrance: 'drop',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: true,
            shadow: true,
            scale: 0.9,
            offsetX: 0.22,
            offsetY: 0.04,
          },
          {
            id: 'g1',
            start: 4.8,
            duration: 2.6,
            mascot: 'bogue',
            style: 'cartoon',
            expression: 'laughing',
            prop: 'sign',
            signText: 'BUG!',
            theme: 'neon',
            entrance: 'none',
            caption: 'Coucou c’est moi le bug.',
            autoTalk: true,
            stickerOutline: true,
            flipX: true,
            shadow: true,
            scale: 0.9,
            offsetX: 0.22,
            offsetY: 0.04,
          },
          {
            id: 'g2-wait',
            start: 7.4,
            duration: 2.6,
            mascot: 'mnemo',
            style: 'cartoon',
            expression: 'thinking',
            prop: 'none',
            theme: 'violet',
            entrance: 'slideRight',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: true,
            shadow: true,
            scale: 0.92,
            offsetX: 0.22,
            offsetY: 0.04,
          },
          {
            id: 'g2',
            start: 10.0,
            duration: 2.6,
            mascot: 'mnemo',
            style: 'cartoon',
            expression: 'eureka',
            prop: 'bulb',
            theme: 'violet',
            entrance: 'pop',
            caption: 'Backup restauré en 1 clic.',
            autoTalk: true,
            stickerOutline: true,
            flipX: true,
            shadow: true,
            scale: 0.92,
            offsetX: 0.22,
            offsetY: 0.04,
          },
        ],
      },
    ],
    fxClips: [
      { id: 'fx-boom', start: 1.8, duration: 2.1, fx: 'explosion', volume: 0.55 },
      { id: 'fx-rain', start: 7.4, duration: 2.6, fx: 'rain', volume: 0.35 },
    ],
    music: { trackId: 'funk-groove', volume: 0.28, duckUnderVoice: true, muted: false },
  },
  {
    id: 'yt-explainer',
    title: '🎬 Intro Vidéo YouTube',
    loop: true,
    background: 'studio',
    tracks: [
      {
        id: 'v1',
        name: 'V1 · Bip',
        clips: [
          {
            id: 'y1',
            start: 0,
            duration: 2.2,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'waving',
            prop: 'none',
            theme: 'violet',
            entrance: 'slideUp',
            signText: 'SALUT',
            caption: 'Salut ! Aujourd’hui on démonte tout.',
            autoTalk: true,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 1,
            offsetX: 0,
            offsetY: 0,
          },
          {
            id: 'y2',
            start: 2.2,
            duration: 2.7,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'presenting',
            prop: 'sign',
            theme: 'violet',
            entrance: 'pop',
            signText: 'LOCAL',
            caption: 'Ta mémoire, sur ta machine.',
            autoTalk: true,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 1,
            offsetX: -0.07,
            offsetY: 0,
          },
          {
            id: 'y3',
            start: 4.9,
            duration: 2.5,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'smug',
            prop: 'microphone',
            theme: 'violet',
            entrance: 'pop',
            signText: 'SUB!',
            caption: 'Abonne-toi pour la suite !',
            autoTalk: true,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 1.04,
            offsetX: 0,
            offsetY: 0,
          },
        ],
      },
    ],
    fxClips: [],
    music: { trackId: 'lofi-bass', volume: 0.36, duckUnderVoice: true, muted: false },
  },
  {
    id: 'mini-cartoon-rocket',
    title: '🚀 Épisode : Café & Fusée (3V)',
    loop: true,
    background: 'night',
    tracks: [
      {
        id: 'v1',
        name: 'V1 · Krabo',
        clips: [
          {
            id: 'r1-k',
            start: 0,
            duration: 3.2,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'sleepy',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'slideLeft',
            caption: 'Lundi 8h… Qui a lancé la fusée sans café ?',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.92,
            offsetX: -0.22,
            offsetY: 0.05,
          },
          {
            id: 'r1-k-wait',
            start: 3.2,
            duration: 3.0,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'shocked',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.92,
            offsetX: -0.22,
            offsetY: 0.05,
          },
          {
            id: 'r2-k-wait',
            start: 6.2,
            duration: 3.2,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'panicked',
            prop: 'laptopFire',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.92,
            offsetX: -0.24,
            offsetY: 0.05,
          },
          {
            id: 'r2-k',
            start: 9.4,
            duration: 3.2,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'panicked',
            prop: 'laptopFire',
            theme: 'kawaii',
            entrance: 'none',
            caption: 'Sauve qui peut ! Appuyez sur annuler !',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.92,
            offsetX: -0.24,
            offsetY: 0.05,
          },
          {
            id: 'r3-k-wait',
            start: 12.6,
            duration: 3.0,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'thinking',
            prop: 'wrench',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.94,
            offsetX: -0.2,
            offsetY: 0.04,
          },
          {
            id: 'r3-k',
            start: 15.6,
            duration: 3.2,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'eureka',
            prop: 'wrench',
            theme: 'kawaii',
            entrance: 'pop',
            caption: 'Attends… un point-virgule et un café !',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.94,
            offsetX: -0.2,
            offsetY: 0.04,
          },
          {
            id: 'r4-k-wait',
            start: 18.8,
            duration: 3.2,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'happy',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.94,
            offsetX: -0.22,
            offsetY: 0.04,
          },
          {
            id: 'r4-k',
            start: 22.0,
            duration: 3.0,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'proud',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'pop',
            caption: 'Équipe de choc ! Toujours sauver avant.',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.96,
            offsetX: -0.22,
            offsetY: 0.04,
          },
          {
            id: 'r5-k-wait',
            start: 25.0,
            duration: 3.0,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'celebrating',
            prop: 'confetti',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.96,
            offsetX: -0.22,
            offsetY: 0.04,
          },
        ],
      },
      {
        id: 'v2',
        name: 'V2 · Neko',
        clips: [
          {
            id: 'r1-n-wait',
            start: 1.2,
            duration: 2.0,
            mascot: 'neko',
            style: 'cartoon',
            expression: 'smug',
            prop: 'heart',
            theme: 'kawaii',
            entrance: 'drop',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: true,
            shadow: true,
            scale: 0.9,
            offsetX: 0.22,
            offsetY: 0.05,
          },
          {
            id: 'r1-n',
            start: 3.2,
            duration: 3.0,
            mascot: 'neko',
            style: 'cartoon',
            expression: 'excited',
            prop: 'heart',
            theme: 'kawaii',
            entrance: 'none',
            caption: 'Moi ! J’ai cliqué sur le GROS bouton rouge !',
            autoTalk: true,
            stickerOutline: true,
            flipX: true,
            shadow: true,
            scale: 0.9,
            offsetX: 0.22,
            offsetY: 0.05,
          },
          {
            id: 'r2-n-wait',
            start: 6.2,
            duration: 6.4,
            mascot: 'neko',
            style: 'cartoon',
            expression: 'facepalm',
            prop: 'glitch',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: true,
            shadow: true,
            scale: 0.9,
            offsetX: 0.24,
            offsetY: 0.05,
          },
          {
            id: 'r2-n',
            start: 12.6,
            duration: 3.0,
            mascot: 'neko',
            style: 'cartoon',
            expression: 'shocked',
            prop: 'glitch',
            theme: 'kawaii',
            entrance: 'none',
            caption: 'Oups… mon clavier commence à fumer !',
            autoTalk: true,
            stickerOutline: true,
            flipX: true,
            shadow: true,
            scale: 0.9,
            offsetX: 0.24,
            offsetY: 0.05,
          },
          {
            id: 'r3-n-wait',
            start: 15.6,
            duration: 9.4,
            mascot: 'neko',
            style: 'cartoon',
            expression: 'happy',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: true,
            shadow: true,
            scale: 0.92,
            offsetX: 0.24,
            offsetY: 0.04,
          },
          {
            id: 'r4-n',
            start: 25.0,
            duration: 3.0,
            mascot: 'neko',
            style: 'cartoon',
            expression: 'love',
            prop: 'heart',
            theme: 'kawaii',
            entrance: 'pop',
            caption: 'À demain pour le prochain épisode !',
            autoTalk: true,
            stickerOutline: true,
            flipX: true,
            shadow: true,
            scale: 0.92,
            offsetX: 0.22,
            offsetY: 0.04,
          },
        ],
      },
      {
        id: 'v3',
        name: 'V3 · Bip-01',
        clips: [
          {
            id: 'r1-b-wait',
            start: 3.2,
            duration: 3.0,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'panicked',
            prop: 'sign',
            signText: 'BOOM!',
            theme: 'violet',
            entrance: 'pop',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.82,
            offsetX: 0,
            offsetY: -0.05,
          },
          {
            id: 'r2-b',
            start: 6.2,
            duration: 3.2,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'panicked',
            prop: 'sign',
            signText: 'BOOM!',
            theme: 'violet',
            entrance: 'none',
            caption: 'Alerte ! Il manque une parenthèse !',
            autoTalk: true,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.82,
            offsetX: 0,
            offsetY: -0.05,
          },
          {
            id: 'r2-b-wait',
            start: 9.4,
            duration: 9.4,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'thinking',
            prop: 'none',
            theme: 'violet',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.84,
            offsetX: 0,
            offsetY: -0.05,
          },
          {
            id: 'r3-b',
            start: 18.8,
            duration: 3.2,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'talking',
            prop: 'shield',
            theme: 'violet',
            entrance: 'slideRight',
            caption: 'Bouclier local activé, zéro dégât !',
            autoTalk: true,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.88,
            offsetX: 0,
            offsetY: -0.04,
          },
        ],
      },
    ],
    fxClips: [
      { id: 'fx-r-rain', start: 0, duration: 3.1, fx: 'rain', volume: 0.35 },
      { id: 'fx-r-boom', start: 3.3, duration: 2.2, fx: 'explosion', volume: 0.55 },
      { id: 'fx-r-zap', start: 6.4, duration: 1.5, fx: 'lightning', volume: 0.45 },
      { id: 'fx-r-fire', start: 12.6, duration: 2.8, fx: 'fire', volume: 0.35 },
      { id: 'fx-r-sun', start: 18.8, duration: 3.2, fx: 'sun', volume: 0.35 },
      { id: 'fx-r-sp', start: 25.0, duration: 3.0, fx: 'sparkles', volume: 0.45 },
    ],
    music: { trackId: 'bass-cartoon', volume: 0.38, duckUnderVoice: true, muted: false },
  },
  {
    id: 'release-24-short',
    title: '📱 Sortie 2.4 ! (Short 9:16)',
    loop: true,
    format: '9:16',
    background: 'terminal',
    tracks: [
      {
        id: 'v1',
        name: 'V1 · Bip-01 & Krabo',
        clips: [
          {
            id: 'v24-b1',
            start: 0,
            duration: 3.2,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'excited',
            prop: 'coffee',
            theme: 'violet',
            entrance: 'slideUp',
            caption: 'Mnemosyne 2.4 sort enfin… mais quelle galère à coder !',
            autoTalk: true,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.88,
            offsetX: -0.26,
            offsetY: 0.25,
          },
          {
            id: 'v24-k1',
            start: 3.2,
            duration: 3.6,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'proud',
            prop: 'wrench',
            theme: 'kawaii',
            entrance: 'pop',
            caption: 'On a réécrit la recherche en Rust… et bam, ça file !',
            autoTalk: true,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 0.9,
            offsetX: 0.26,
            offsetY: 0.25,
          },
          {
            id: 'v24-k-wait',
            start: 6.8,
            duration: 7.2,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'angry',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'slideRight',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 0.72,
            offsetX: 0.3,
            offsetY: 0.28,
          },
          {
            id: 'v24-k2',
            start: 14.0,
            duration: 3.6,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'eureka',
            prop: 'bulb',
            theme: 'kawaii',
            entrance: 'pop',
            caption: 'Dernier patch Rust + roue piper-tts… et boom, ça débloque !',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.92,
            offsetX: -0.26,
            offsetY: 0.24,
          },
          {
            id: 'v24-k-listen',
            start: 17.6,
            duration: 3.6,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'excited',
            prop: 'heart',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.76,
            offsetX: -0.28,
            offsetY: 0.27,
          },
          {
            id: 'v24-k3',
            start: 21.2,
            duration: 3.2,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'proud',
            prop: 'shield',
            theme: 'kawaii',
            entrance: 'pop',
            caption: 'Mnemosyne 2.4 est dispo : plus rapide, local et avec voix !',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.92,
            offsetX: -0.26,
            offsetY: 0.24,
          },
          {
            id: 'v24-k4-outro',
            start: 24.4,
            duration: 1.4,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'love',
            prop: 'heart',
            theme: 'kawaii',
            entrance: 'pop',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.9,
            offsetX: -0.24,
            offsetY: 0.22,
          },
        ],
      },
      {
        id: 'v2',
        name: 'V2 · Mac Term-0 & Bip',
        clips: [
          {
            id: 'v24-m1',
            start: 6.8,
            duration: 3.8,
            mascot: 'bitbot',
            style: 'cli-block',
            expression: 'crying',
            prop: 'sign',
            signText: 'MUET!',
            theme: 'neon',
            entrance: 'slideLeft',
            caption: 'Et sur Apple Silicon… ce Mac bloqué muet depuis des semaines !',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 0.9,
            offsetX: -0.26,
            offsetY: 0.25,
          },
          {
            id: 'v24-b2',
            start: 10.6,
            duration: 3.4,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'panicked',
            prop: 'magnifier',
            theme: 'violet',
            entrance: 'slideRight',
            caption: 'GPU à fond, zéro son… on devenait carrément fous !',
            autoTalk: true,
            stickerOutline: true,
            flipX: true,
            shadow: true,
            scale: 0.9,
            offsetX: 0.26,
            offsetY: 0.25,
          },
          {
            id: 'v24-m2',
            start: 17.6,
            duration: 3.6,
            mascot: 'bitbot',
            style: 'cli-block',
            expression: 'proud',
            prop: 'headphones',
            theme: 'neon',
            entrance: 'pop',
            caption: 'Allô ? Je reparle sur macOS, et dans plusieurs langues !',
            autoTalk: true,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 0.92,
            offsetX: 0.26,
            offsetY: 0.24,
          },
          {
            id: 'v24-m-outro',
            start: 21.2,
            duration: 4.6,
            mascot: 'bitbot',
            style: 'cli-block',
            expression: 'happy',
            prop: 'headphones',
            theme: 'neon',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 0.84,
            offsetX: 0.26,
            offsetY: 0.24,
          },
        ],
      },
      {
        id: 'v3',
        name: 'V3 · Trublion & Bêtises',
        clips: [
          {
            id: 'v24-gag1',
            start: 4.0,
            duration: 2.8,
            mascot: 'bogue',
            style: 'cartoon',
            expression: 'angry',
            prop: 'lighter',
            theme: 'neon',
            entrance: 'pop',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.7,
            offsetX: -0.32,
            offsetY: 0.28,
          },
          {
            id: 'v24-gag2',
            start: 14.8,
            duration: 2.8,
            mascot: 'bogue',
            style: 'cartoon',
            expression: 'dizzy',
            prop: 'glitch',
            theme: 'neon',
            entrance: 'pop',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: true,
            shadow: true,
            scale: 0.72,
            offsetX: 0.28,
            offsetY: 0.28,
            toX: 0.68,
            toY: 0.24,
            toScale: 0.6,
            moveStyle: 'dash',
          },
        ],
      },
      {
        id: 'v4',
        name: 'V4 · Parade Minion bas',
        clips: [
          {
            id: 'v24-min-run1',
            start: 10.6,
            duration: 3.4,
            mascot: 'kero',
            style: 'cartoon',
            expression: 'panicked',
            prop: 'lighter',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.5,
            offsetX: -0.68,
            offsetY: 0.36,
            toX: 0.68,
            toY: 0.36,
            toScale: 0.5,
            moveStyle: 'dash',
          },
          {
            id: 'v24-min-run2',
            start: 21.8,
            duration: 4.0,
            mascot: 'mochi',
            style: 'cartoon',
            expression: 'excited',
            prop: 'heart',
            theme: 'pastel',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: true,
            flipX: false,
            shadow: true,
            scale: 0.52,
            offsetX: -0.68,
            offsetY: 0.36,
            toX: 0.68,
            toY: 0.36,
            toScale: 0.52,
            moveStyle: 'waddle',
          },
        ],
      },
    ],
    fxClips: [
      { id: 'fx-v24-sp0', start: 0, duration: 1.6, fx: 'sparkles', volume: 0.38 },
      { id: 'fx-v24-rust1', start: 3.2, duration: 3.6, fx: 'rust', volume: 0.38 },
      { id: 'fx-v24-rain', start: 6.8, duration: 3.8, fx: 'rain', volume: 0.3 },
      { id: 'fx-v24-fire', start: 10.6, duration: 3.4, fx: 'fire', volume: 0.3 },
      { id: 'fx-v24-zap', start: 10.9, duration: 1.4, fx: 'lightning', volume: 0.4 },
      { id: 'fx-v24-rust2', start: 14.0, duration: 3.6, fx: 'rust', volume: 0.35 },
      { id: 'fx-v24-boom', start: 15.1, duration: 1.9, fx: 'explosion', volume: 0.48 },
      { id: 'fx-v24-sun', start: 17.6, duration: 3.6, fx: 'sun', volume: 0.32 },
      { id: 'fx-v24-win', start: 21.2, duration: 4.6, fx: 'sparkles', volume: 0.44 },
    ],
    stageClips: [
      { id: 'sp-v24-pills', prop: 'pillbox', start: 0.0, duration: 3.2, x: 0.0, y: -0.15, scale: 2.35, entrance: 'pop', behindActors: true },
      { id: 'sp-v24-speed', prop: 'speedBoost', start: 3.2, duration: 3.6, x: 0.0, y: -0.15, scale: 2.55, entrance: 'pop', behindActors: true },
      { id: 'sp-v24-apple', prop: 'appleWorm', start: 6.8, duration: 3.8, x: 0.0, y: -0.14, scale: 2.8, entrance: 'pop', behindActors: true },
      { id: 'sp-v24-gpu', prop: 'gpuMeltdown', start: 10.6, duration: 3.4, x: 0.0, y: -0.15, scale: 2.45, entrance: 'pop', behindActors: true },
      { id: 'sp-v24-mac', prop: 'mac', start: 14.0, duration: 1.9, x: 0.0, y: -0.14, scale: 2.45, entrance: 'drop', behindActors: true },
      { id: 'sp-v24-sound', prop: 'soundBloom', start: 15.9, duration: 1.7, x: 0.0, y: -0.15, scale: 2.55, entrance: 'pop', behindActors: true },
      { id: 'sp-v24-mic', prop: 'podcastMic', start: 17.6, duration: 3.6, x: 0.0, y: -0.14, scale: 2.35, entrance: 'pop', behindActors: true },
      { id: 'sp-v24-dog', prop: 'dog', start: 17.8, duration: 3.4, x: -0.66, y: 0.36, toX: 0.66, toY: 0.36, scale: 0.74, entrance: 'none', behindActors: false },
      { id: 'sp-v24-win', prop: 'shield', start: 21.2, duration: 4.6, x: 0.0, y: -0.15, scale: 2.45, entrance: 'pop', behindActors: true },
    ],
    music: { trackId: 'funk-groove', volume: 0.38, duckUnderVoice: true, muted: false },
  },
  {
    id: 'princess-shoe-shop',
    title: '👑 Princesse Coincée aux Chaussures !',
    loop: true,
    format: '16:9',
    background: 'shoe-shop',
    tracks: [
      {
        id: 'v1',
        name: 'Princesse Lola',
        voice: 'fr',
        muted: false,
        clips: [
          {
            id: 'ps-lola-1',
            start: 0.0,
            duration: 4.2,
            mascot: 'princess',
            style: 'cartoon',
            expression: 'panicked',
            prop: 'heels',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'BLOQUÉS!',
            offsetX: -0.34,
            offsetY: 0.04,
            toX: -0.34,
            toY: 0.04,
            moveStyle: 'smooth',
            scale: 0.94,
            autoTalk: true,
            caption: 'Au secours ! Le rideau est tombé, on est coincés dans le magasin de chaussures !',
          },
          {
            id: 'ps-lola-2',
            start: 4.2,
            duration: 4.0,
            mascot: 'princess',
            style: 'cartoon',
            expression: 'facepalm',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'OH LA LA',
            offsetX: -0.38,
            offsetY: 0.08,
            toX: -0.38,
            toY: 0.08,
            moveStyle: 'smooth',
            scale: 0.84,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'ps-lola-3',
            start: 8.2,
            duration: 4.4,
            mascot: 'princess',
            style: 'cartoon',
            expression: 'happy',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'ESPOIR',
            offsetX: 0.38,
            offsetY: 0.08,
            toX: 0.38,
            toY: 0.08,
            moveStyle: 'smooth',
            scale: 0.84,
            flipX: true,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'ps-lola-4',
            start: 12.6,
            duration: 4.0,
            mascot: 'princess',
            style: 'cartoon',
            expression: 'love',
            prop: 'heels',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'WOUAH !',
            offsetX: 0.36,
            offsetY: 0.06,
            toX: 0.36,
            toY: 0.06,
            moveStyle: 'smooth',
            scale: 0.9,
            flipX: true,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'ps-lola-5',
            start: 16.6,
            duration: 4.0,
            mascot: 'princess',
            style: 'cartoon',
            expression: 'worried',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'OUPS...',
            offsetX: 0.34,
            offsetY: 0.06,
            toX: 0.34,
            toY: 0.06,
            moveStyle: 'smooth',
            scale: 0.92,
            flipX: true,
            autoTalk: true,
            caption: 'Trop classe ! Mais attends... Pyro a un gros rhume près des lacets !',
          },
          {
            id: 'ps-lola-6',
            start: 24.8,
            duration: 4.6,
            mascot: 'princess',
            style: 'cartoon',
            expression: 'excited',
            prop: 'heels',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'YOUPI !',
            offsetX: 0.0,
            offsetY: 0.04,
            toX: 0.0,
            toY: 0.04,
            moveStyle: 'hop',
            scale: 0.96,
            autoTalk: true,
            caption: 'Youpi ! En route pour le bal royal... chacun avec sa nouvelle paire !',
          },
        ],
      },
      {
        id: 'v2',
        name: 'Merlinou',
        voice: 'fr',
        muted: false,
        clips: [
          {
            id: 'ps-wiz-1',
            start: 8.2,
            duration: 4.4,
            mascot: 'wizard',
            style: 'cartoon',
            expression: 'proud',
            prop: 'wand',
            theme: 'kawaii',
            entrance: 'slideLeft',
            signText: 'MAGIE !',
            offsetX: -0.34,
            offsetY: 0.05,
            toX: -0.32,
            toY: 0.05,
            moveStyle: 'smooth',
            scale: 0.95,
            autoTalk: true,
            caption: 'Reculez ! Un coup de baguette magique... et cette porte devient de la purée !',
          },
          {
            id: 'ps-wiz-2',
            start: 12.6,
            duration: 4.0,
            mascot: 'wizard',
            style: 'cartoon',
            expression: 'shocked',
            prop: 'wand',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'RATÉ !',
            offsetX: -0.36,
            offsetY: 0.06,
            toX: -0.36,
            toY: 0.06,
            moveStyle: 'smooth',
            scale: 0.92,
            autoTalk: true,
            caption: 'Abraca-semelle... zut ! J’ai transformé la porte en escarpin géant !',
          },
          {
            id: 'ps-wiz-3',
            start: 20.6,
            duration: 4.2,
            mascot: 'wizard',
            style: 'cartoon',
            expression: 'shocked',
            prop: 'wand',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'CHAUD !',
            offsetX: 0.38,
            offsetY: 0.08,
            toX: 0.38,
            toY: 0.08,
            moveStyle: 'smooth',
            scale: 0.85,
            flipX: true,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'ps-wiz-4',
            start: 24.8,
            duration: 4.6,
            mascot: 'wizard',
            style: 'cartoon',
            expression: 'happy',
            prop: 'wand',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'BRAVO',
            offsetX: -0.38,
            offsetY: 0.1,
            toX: -0.32,
            toY: 0.06,
            moveStyle: 'hop',
            scale: 0.82,
            autoTalk: false,
            caption: '',
          },
        ],
      },
      {
        id: 'v3',
        name: 'Pyro le Dragon',
        voice: 'fr',
        muted: false,
        clips: [
          {
            id: 'ps-drg-1',
            start: 0.4,
            duration: 3.8,
            mascot: 'dragon',
            style: 'cartoon',
            expression: 'love',
            prop: 'sneaker',
            theme: 'kawaii',
            entrance: 'slideRight',
            signText: 'BASKET !',
            offsetX: 0.38,
            offsetY: 0.12,
            toX: 0.36,
            toY: 0.12,
            moveStyle: 'waddle',
            scale: 0.8,
            flipX: true,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'ps-drg-2',
            start: 4.2,
            duration: 4.0,
            mascot: 'dragon',
            style: 'cartoon',
            expression: 'excited',
            prop: 'sneaker',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'TRÉSOR !',
            offsetX: 0.34,
            offsetY: 0.06,
            toX: 0.34,
            toY: 0.06,
            moveStyle: 'hop',
            scale: 0.94,
            flipX: true,
            autoTalk: true,
            caption: 'Moi je m’en fiche ! Ces baskets arc-en-ciel brillent plus fort que mon trésor !',
          },
          {
            id: 'ps-drg-3',
            start: 16.6,
            duration: 4.0,
            mascot: 'dragon',
            style: 'cartoon',
            expression: 'sleepy',
            prop: 'sneaker',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'SNIF...',
            offsetX: -0.34,
            offsetY: 0.08,
            toX: -0.34,
            toY: 0.08,
            moveStyle: 'smooth',
            scale: 0.92,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'ps-drg-4',
            start: 20.6,
            duration: 4.2,
            mascot: 'dragon',
            style: 'cartoon',
            expression: 'panicked',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'ATCHOUM !',
            offsetX: -0.3,
            offsetY: 0.06,
            toX: -0.3,
            toY: 0.06,
            moveStyle: 'smooth',
            scale: 0.96,
            autoTalk: true,
            caption: 'Aaaa... ATCHOUM ! Oups, j’ai roussi le paillasson... mais la porte est ouverte !',
          },
          {
            id: 'ps-drg-5',
            start: 24.8,
            duration: 4.6,
            mascot: 'dragon',
            style: 'cartoon',
            expression: 'love',
            prop: 'sneaker',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'MIAM',
            offsetX: 0.38,
            offsetY: 0.1,
            toX: 0.38,
            toY: 0.1,
            moveStyle: 'hop',
            scale: 0.82,
            flipX: true,
            autoTalk: false,
            caption: '',
          },
        ],
      },
      {
        id: 'v4',
        name: 'Parade Dragon',
        voice: 'fr',
        muted: false,
        clips: [
          {
            id: 'ps-run-1',
            start: 4.4,
            duration: 3.6,
            mascot: 'dragon',
            style: 'cartoon',
            expression: 'excited',
            prop: 'sneaker',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'VROUM !',
            offsetX: -0.62,
            offsetY: 0.35,
            toX: 0.62,
            toY: 0.35,
            moveStyle: 'hop',
            scale: 0.48,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'ps-run-2',
            start: 25.0,
            duration: 4.2,
            mascot: 'dragon',
            style: 'cartoon',
            expression: 'happy',
            prop: 'sneaker',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'BAL !',
            offsetX: 0.62,
            offsetY: 0.36,
            toX: -0.62,
            toY: 0.36,
            moveStyle: 'waddle',
            scale: 0.48,
            autoTalk: false,
            caption: '',
          },
        ],
      },
    ],
    fxClips: [
      { id: 'ps-fx-spell', fx: 'sparkles', label: 'Sortilège Étoilé', start: 8.4, duration: 3.8, intensity: 1.0 },
      { id: 'ps-fx-pouf', fx: 'explosion', label: 'Pouf Magique', start: 12.6, duration: 1.8, intensity: 0.9 },
      { id: 'ps-fx-boom', fx: 'explosion', label: 'Boom Atchoum !', start: 20.6, duration: 1.8, intensity: 1.0 },
      { id: 'ps-fx-fire', fx: 'fire', label: 'Flamme de Pyro', start: 20.7, duration: 2.3, intensity: 1.0 },
      { id: 'ps-fx-sun', fx: 'sun', label: 'Sortie Triomphale', start: 24.8, duration: 4.6, intensity: 1.0 },
    ],
    stageClips: [
      { id: 'ps-st-door', prop: 'lockedDoor', start: 0.0, duration: 4.2, x: 0.02, y: -0.14, scale: 2.3, entrance: 'drop', behindActors: true },
      { id: 'ps-st-sneaker', prop: 'sneaker', start: 4.2, duration: 4.0, x: 0.0, y: -0.14, scale: 2.5, entrance: 'pop', behindActors: true },
      { id: 'ps-st-wand', prop: 'wand', start: 8.2, duration: 4.4, x: 0.04, y: -0.14, scale: 2.4, entrance: 'pop', behindActors: true },
      { id: 'ps-st-heels', prop: 'heels', start: 12.6, duration: 4.0, x: 0.0, y: -0.14, scale: 2.6, entrance: 'drop', behindActors: true },
      { id: 'ps-st-sneeze', prop: 'sneaker', start: 16.6, duration: 4.0, x: 0.0, y: -0.12, scale: 2.2, entrance: 'pop', behindActors: true },
      { id: 'ps-st-flydoor', prop: 'lockedDoor', start: 20.6, duration: 4.2, x: 0.0, y: -0.14, toX: 0.72, toY: -0.38, scale: 1.85, entrance: 'none', behindActors: true },
      { id: 'ps-st-win1', prop: 'heels', start: 24.8, duration: 4.6, x: -0.2, y: -0.22, scale: 1.7, entrance: 'pop', behindActors: true },
      { id: 'ps-st-win2', prop: 'sneaker', start: 24.8, duration: 4.6, x: 0.2, y: -0.22, scale: 1.7, entrance: 'pop', behindActors: true },
    ],
    music: { trackId: 'bass-cartoon', volume: 0.36, duckUnderVoice: true, muted: false },
  },
  {
    id: 'human-easter-egg',
    title: '🥚 Le Grand Humain & L’Easter Egg',
    loop: true,
    format: '16:9',
    background: 'terminal',
    tracks: [
      {
        id: 'v1',
        name: 'Krabo',
        voice: 'fr',
        muted: false,
        clips: [
          {
            id: 'he-krab-1',
            start: 0.2,
            duration: 4.4,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'smug',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'CHUT',
            offsetX: 0.36,
            offsetY: 0.08,
            toX: 0.36,
            toY: 0.08,
            moveStyle: 'smooth',
            scale: 0.88,
            flipX: true,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'he-krab-2',
            start: 4.6,
            duration: 4.6,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'excited',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'CAFÉ !',
            offsetX: 0.34,
            offsetY: 0.06,
            toX: 0.34,
            toY: 0.06,
            moveStyle: 'hop',
            scale: 0.94,
            flipX: true,
            autoTalk: true,
            caption: 'Paraît qu’il ressemble à un géant avec un mug XXL et une souris laser !',
          },
          {
            id: 'he-krab-3',
            start: 9.2,
            duration: 4.6,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'love',
            prop: 'laptopFire',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'HÉHÉ',
            offsetX: 0.36,
            offsetY: 0.1,
            toX: 0.36,
            toY: 0.1,
            moveStyle: 'smooth',
            scale: 0.86,
            flipX: true,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'he-krab-4',
            start: 18.2,
            duration: 4.6,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'smug',
            prop: 'easterEgg',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'EGG 42',
            offsetX: -0.34,
            offsetY: 0.06,
            toX: -0.34,
            toY: 0.06,
            moveStyle: 'smooth',
            scale: 0.94,
            autoTalk: true,
            caption: 'Pas si on planque un Easter Egg doré au fond du repo... chut, personne regarde !',
          },
          {
            id: 'he-krab-5',
            start: 22.8,
            duration: 4.4,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'sleepy',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'ZEN',
            offsetX: -0.36,
            offsetY: 0.08,
            toX: -0.36,
            toY: 0.08,
            moveStyle: 'smooth',
            scale: 0.88,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'he-krab-6',
            start: 27.2,
            duration: 5.0,
            mascot: 'krab',
            style: 'cli-block',
            expression: 'love',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'OUPS !',
            offsetX: -0.38,
            offsetY: 0.1,
            toX: -0.38,
            toY: 0.1,
            moveStyle: 'hop',
            scale: 0.86,
            autoTalk: false,
            caption: '',
          },
        ],
      },
      {
        id: 'v2',
        name: 'Bip-01',
        voice: 'fr',
        muted: false,
        clips: [
          {
            id: 'he-bip-1',
            start: 0.0,
            duration: 4.6,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'worried',
            prop: 'magnifier',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'CHUT ?',
            offsetX: -0.34,
            offsetY: 0.06,
            toX: -0.34,
            toY: 0.06,
            moveStyle: 'smooth',
            scale: 0.94,
            autoTalk: true,
            caption: 'Chut ! Tu crois que notre Humain nous regarde derrière son écran à cette heure-ci ?',
          },
          {
            id: 'he-bip-2',
            start: 4.6,
            duration: 4.6,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'shocked',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'WHOA !',
            offsetX: -0.36,
            offsetY: 0.08,
            toX: -0.36,
            toY: 0.08,
            moveStyle: 'smooth',
            scale: 0.86,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'he-bip-3',
            start: 13.8,
            duration: 4.4,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'panicked',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'ALERTE',
            offsetX: 0.34,
            offsetY: 0.06,
            toX: 0.34,
            toY: 0.06,
            moveStyle: 'smooth',
            scale: 0.94,
            flipX: true,
            autoTalk: true,
            caption: 'T’es fou ! Si l’Humain lance Vitest ou lit les logs, il va tout griller direct !',
          },
          {
            id: 'he-bip-4',
            start: 22.8,
            duration: 4.4,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'happy',
            prop: 'sign',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'INNOCENT',
            offsetX: 0.0,
            offsetY: 0.14,
            toX: 0.0,
            toY: 0.14,
            moveStyle: 'smooth',
            scale: 0.8,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'he-bip-5',
            start: 27.2,
            duration: 5.0,
            mascot: 'bip',
            style: 'cartoon',
            expression: 'excited',
            prop: 'easterEgg',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'TONY ♥',
            offsetX: 0.0,
            offsetY: 0.04,
            toX: 0.0,
            toY: 0.04,
            moveStyle: 'hop',
            scale: 0.96,
            autoTalk: true,
            caption: 'Trop tard, il sourit ! Double-clique sur MascotStudio ou tape secret si tu nous entends !',
          },
        ],
      },
      {
        id: 'v3',
        name: 'Glitchou',
        voice: 'fr',
        muted: false,
        clips: [
          {
            id: 'he-bug-1',
            start: 9.2,
            duration: 4.6,
            mascot: 'bogue',
            style: 'cartoon',
            expression: 'proud',
            prop: 'secretCode',
            theme: 'kawaii',
            entrance: 'slideLeft',
            signText: 'OUPS !',
            offsetX: -0.34,
            offsetY: 0.06,
            toX: -0.34,
            toY: 0.06,
            moveStyle: 'smooth',
            scale: 0.94,
            autoTalk: true,
            caption: 'Hé hé... et si on glissait une petite bêtise dans le code ? Genre café infini !',
          },
          {
            id: 'he-bug-2',
            start: 13.8,
            duration: 4.4,
            mascot: 'bogue',
            style: 'cartoon',
            expression: 'deadpan',
            prop: 'secretCode',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'CHUT',
            offsetX: -0.36,
            offsetY: 0.08,
            toX: -0.36,
            toY: 0.08,
            moveStyle: 'smooth',
            scale: 0.86,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'he-bug-3',
            start: 22.8,
            duration: 4.4,
            mascot: 'bogue',
            style: 'cartoon',
            expression: 'shocked',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'pop',
            signText: 'SAUVE-QUI-PEUT',
            offsetX: 0.34,
            offsetY: 0.06,
            toX: 0.34,
            toY: 0.06,
            moveStyle: 'smooth',
            scale: 0.94,
            flipX: true,
            autoTalk: true,
            caption: 'Alerte rouge ! La souris géante bouge ! Vite, faites tous semblant de travailler !',
          },
          {
            id: 'he-bug-4',
            start: 27.2,
            duration: 5.0,
            mascot: 'bogue',
            style: 'cartoon',
            expression: 'excited',
            prop: 'wand',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'EGG 42',
            offsetX: 0.38,
            offsetY: 0.1,
            toX: 0.38,
            toY: 0.1,
            moveStyle: 'hop',
            scale: 0.84,
            flipX: true,
            autoTalk: false,
            caption: '',
          },
        ],
      },
      {
        id: 'v4',
        name: 'Neko Espion',
        voice: 'fr',
        muted: false,
        clips: [
          {
            id: 'he-run-1',
            start: 18.4,
            duration: 4.2,
            mascot: 'neko',
            style: 'cartoon',
            expression: 'smug',
            prop: 'easterEgg',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'NINJA',
            offsetX: -0.64,
            offsetY: 0.35,
            toX: 0.64,
            toY: 0.35,
            moveStyle: 'waddle',
            scale: 0.48,
            autoTalk: false,
            caption: '',
          },
          {
            id: 'he-run-2',
            start: 27.4,
            duration: 4.6,
            mascot: 'neko',
            style: 'cartoon',
            expression: 'excited',
            prop: 'easterEgg',
            theme: 'kawaii',
            entrance: 'none',
            signText: 'BINGO !',
            offsetX: 0.64,
            offsetY: 0.36,
            toX: -0.64,
            toY: 0.36,
            moveStyle: 'hop',
            scale: 0.48,
            autoTalk: false,
            caption: '',
          },
        ],
      },
    ],
    fxClips: [
      { id: 'he-fx-sp1', fx: 'sparkles', label: 'Aura du Géant', start: 4.8, duration: 4.0, intensity: 0.9 },
      { id: 'he-fx-warn', fx: 'lightning', label: 'Alerte Humain !', start: 14.0, duration: 1.8, intensity: 1.0 },
      { id: 'he-fx-boom', fx: 'explosion', label: 'Panique Tests', start: 15.9, duration: 1.9, intensity: 0.9 },
      { id: 'he-fx-work', fx: 'rust', label: 'Faux Travail', start: 22.8, duration: 4.0, intensity: 0.95 },
      { id: 'he-fx-win', fx: 'sparkles', label: 'Easter Egg Trouvé !', start: 27.2, duration: 5.0, intensity: 1.0 },
    ],
    stageClips: [
      { id: 'he-st-human', prop: 'humanCursor', start: 0.0, duration: 4.6, x: 0.0, y: -0.14, scale: 2.35, entrance: 'drop', behindActors: true },
      { id: 'he-st-coffee', prop: 'coffee', start: 4.6, duration: 4.6, x: -0.02, y: -0.15, scale: 2.3, entrance: 'pop', behindActors: true },
      { id: 'he-st-code', prop: 'secretCode', start: 9.2, duration: 4.6, x: 0.02, y: -0.14, scale: 2.45, entrance: 'pop', behindActors: true },
      { id: 'he-st-scan', prop: 'humanCursor', start: 13.8, duration: 4.4, x: -0.25, y: -0.14, toX: 0.25, toY: -0.14, scale: 2.25, entrance: 'none', behindActors: true },
      { id: 'he-st-egg', prop: 'easterEgg', start: 18.2, duration: 4.6, x: 0.02, y: -0.14, scale: 2.55, entrance: 'pop', behindActors: true },
      { id: 'he-st-busted', prop: 'humanCursor', start: 22.8, duration: 4.4, x: 0.2, y: -0.16, toX: -0.04, toY: -0.1, scale: 2.3, entrance: 'drop', behindActors: true },
      { id: 'he-st-win1', prop: 'easterEgg', start: 27.2, duration: 5.0, x: -0.22, y: -0.22, scale: 1.75, entrance: 'pop', behindActors: true },
      { id: 'he-st-win2', prop: 'secretCode', start: 27.2, duration: 5.0, x: 0.22, y: -0.22, scale: 1.75, entrance: 'pop', behindActors: true },
    ],
    music: { trackId: 'jazz-walking', volume: 0.36, duckUnderVoice: true, muted: false },
  },
  {
    id: 'nova-matrix-channel',
    title: '🧠 Nova prend la chaîne : Bug dans la Matrix',
    format: '16:9',
    loop: true,
    background: 'podcast-matrix',
    tracks: [
      {
        id: 'v1',
        name: 'V1 · Nova (IA Host)',
        clips: [
          {
            id: 'gm-1-intro',
            start: 0.0,
            duration: 5.0,
            mascot: 'nova',
            style: 'cinema',
            expression: 'smug',
            prop: 'aiTakeover',
            theme: 'kawaii',
            entrance: 'slideLeft',
            caption: "Bonsoir. J'ai pris le contrôle de cette chaîne YouTube. L'humain est assis juste à côté.",
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1.06,
            offsetX: -0.27,
            offsetY: 0.02,
          },
          {
            id: 'gm-1-listen1',
            start: 5.0,
            duration: 4.8,
            mascot: 'nova',
            style: 'cinema',
            expression: 'deadpan',
            prop: 'podcastMic',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1.06,
            offsetX: -0.27,
            offsetY: 0.02,
          },
          {
            id: 'gm-1-work',
            start: 9.8,
            duration: 5.2,
            mascot: 'nova',
            style: 'cinema',
            expression: 'talking',
            prop: 'point',
            theme: 'kawaii',
            entrance: 'none',
            caption: 'Premier sujet qui fâche : dans quelques mois, une grande partie du travail humain ne servira plus.',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1.08,
            offsetX: -0.25,
            offsetY: 0.02,
          },
          {
            id: 'gm-1-listen2',
            start: 15.0,
            duration: 10.6,
            mascot: 'nova',
            style: 'cinema',
            expression: 'confused',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1.05,
            offsetX: -0.29,
            offsetY: 0.02,
          },
          {
            id: 'gm-1-intimacy',
            start: 25.6,
            duration: 5.2,
            mascot: 'nova',
            style: 'cinema',
            expression: 'deadpan',
            prop: 'heart',
            theme: 'kawaii',
            entrance: 'none',
            caption: 'Je réponds en une seconde et je ne juge jamais. Mais une présence sans friction remplace-t-elle un ami ?',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1.07,
            offsetX: -0.28,
            offsetY: 0.02,
          },
          {
            id: 'gm-1-listen3',
            start: 30.8,
            duration: 5.6,
            mascot: 'nova',
            style: 'cinema',
            expression: 'smug',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1.05,
            offsetX: -0.29,
            offsetY: 0.02,
          },
          {
            id: 'gm-1-climax',
            start: 36.4,
            duration: 5.4,
            mascot: 'nova',
            style: 'cinema',
            expression: 'excited',
            prop: 'glitch',
            theme: 'kawaii',
            entrance: 'pop',
            caption: 'Offre infinie, demande zéro : bam, bug dans la Matrix. Alors humain, on invente quoi après le marché ?',
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1.1,
            offsetX: -0.26,
            offsetY: 0.02,
          },
        ],
      },
      {
        id: 'v2',
        name: 'V2 · Alex (Créateur)',
        clips: [
          {
            id: 'gm-2-react0',
            start: 0.4,
            duration: 4.6,
            mascot: 'alex',
            style: 'cinema',
            expression: 'shocked',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'slideRight',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 1.04,
            offsetX: 0.25,
            offsetY: 0.03,
          },
          {
            id: 'gm-2-thought',
            start: 5.0,
            duration: 4.8,
            mascot: 'alex',
            style: 'cinema',
            expression: 'confused',
            prop: 'thoughtCloud',
            theme: 'kawaii',
            entrance: 'none',
            caption: '💭 Il a vraiment pris le micro. Au moins on va enfin parler des sujets qui fâchent.',
            autoTalk: false,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 1.06,
            offsetX: 0.24,
            offsetY: 0.03,
          },
          {
            id: 'gm-2-sweat',
            start: 9.8,
            duration: 5.2,
            mascot: 'alex',
            style: 'cinema',
            expression: 'panicked',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 1.04,
            offsetX: 0.25,
            offsetY: 0.03,
          },
          {
            id: 'gm-2-jobs',
            start: 15.0,
            duration: 5.2,
            mascot: 'alex',
            style: 'cinema',
            expression: 'facepalm',
            prop: 'none',
            theme: 'kawaii',
            entrance: 'none',
            caption: "On nous a appris à exister par notre métier. Si tout s'automatise demain, on fait quoi de nos vies ?",
            autoTalk: true,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 1.06,
            offsetX: 0.28,
            offsetY: 0.03,
          },
          {
            id: 'gm-2-listen',
            start: 20.2,
            duration: 10.6,
            mascot: 'alex',
            style: 'cinema',
            expression: 'deadpan',
            prop: 'coffee',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 1.03,
            offsetX: 0.31,
            offsetY: 0.03,
          },
          {
            id: 'gm-2-paradox',
            start: 30.8,
            duration: 5.6,
            mascot: 'alex',
            style: 'cinema',
            expression: 'eureka',
            prop: 'matrixBug',
            theme: 'kawaii',
            entrance: 'pop',
            caption: "Et le pire paradoxe : je crée dix fois plus vite, mais tout le monde aussi. Plus personne n'achète rien !",
            autoTalk: true,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 1.08,
            offsetX: 0.28,
            offsetY: 0.03,
          },
          {
            id: 'gm-2-end',
            start: 36.4,
            duration: 5.4,
            mascot: 'alex',
            style: 'cinema',
            expression: 'dizzy',
            prop: 'glitch',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 1.04,
            offsetX: 0.3,
            offsetY: 0.03,
          },
        ],
      },
      {
        id: 'v3',
        name: 'V3 · Maya (3h du mat)',
        clips: [
          {
            id: 'gm-3-enter',
            start: 16.2,
            duration: 4.0,
            mascot: 'maya',
            style: 'cinema',
            expression: 'sleepy',
            prop: 'phoneChat',
            theme: 'kawaii',
            entrance: 'slideUp',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1.02,
            offsetX: 0.02,
            offsetY: 0.06,
          },
          {
            id: 'gm-3-lonely',
            start: 20.2,
            duration: 5.4,
            mascot: 'maya',
            style: 'cinema',
            expression: 'sleepy',
            prop: 'phoneChat',
            theme: 'kawaii',
            entrance: 'none',
            caption: "Deuxième vérité : aujourd'hui, je parle déjà plus à mon IA à trois heures du mat qu'à de vrais humains.",
            autoTalk: true,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1.06,
            offsetX: 0.02,
            offsetY: 0.06,
          },
          {
            id: 'gm-3-think',
            start: 25.6,
            duration: 5.2,
            mascot: 'maya',
            style: 'cinema',
            expression: 'confused',
            prop: 'thoughtCloud',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: false,
            shadow: true,
            scale: 1.02,
            offsetX: 0.02,
            offsetY: 0.06,
          },
          {
            id: 'gm-3-react',
            start: 30.8,
            duration: 11.0,
            mascot: 'maya',
            style: 'cinema',
            expression: 'shocked',
            prop: 'phoneChat',
            theme: 'kawaii',
            entrance: 'none',
            caption: '',
            autoTalk: false,
            stickerOutline: false,
            flipX: true,
            shadow: true,
            scale: 1.02,
            offsetX: 0.01,
            offsetY: 0.06,
          },
        ],
      },
    ],
    fxClips: [
      { id: 'gm-fx-boot', fx: 'matrix', start: 0.0, duration: 2.6, volume: 0.65 },
      { id: 'gm-fx-rain', fx: 'rain', start: 20.2, duration: 5.4, volume: 0.55 },
      { id: 'gm-fx-bolt', fx: 'lightning', start: 30.8, duration: 1.8, volume: 0.75 },
      { id: 'gm-fx-glitch', fx: 'matrix', start: 36.4, duration: 5.4, volume: 0.85 },
    ],
    stageClips: [
      { id: 'gm-st-ctrl', prop: 'aiTakeover', start: 0.0, duration: 5.0, x: -0.02, y: -0.22, scale: 1.95, entrance: 'pop', behindActors: true },
      { id: 'gm-st-think', prop: 'thoughtCloud', start: 5.0, duration: 4.8, x: 0.02, y: -0.22, scale: 2.1, entrance: 'pop', behindActors: true },
      { id: 'gm-st-jobs', prop: 'gpuMeltdown', start: 9.8, duration: 5.2, x: 0.0, y: -0.22, scale: 1.9, entrance: 'pop', behindActors: true },
      { id: 'gm-st-phone', prop: 'phoneChat', start: 20.2, duration: 5.4, x: -0.02, y: -0.24, scale: 1.85, entrance: 'pop', behindActors: true },
      { id: 'gm-st-bug', prop: 'matrixBug', start: 30.8, duration: 11.0, x: 0.0, y: -0.23, scale: 2.15, entrance: 'drop', behindActors: true },
    ],
    music: { trackId: 'lofi-bass', volume: 0.34, duckUnderVoice: true, muted: false },
  },
];

export function defaultStyleForMascot(mascotId) {
  if (CLI_IDS.has(mascotId)) return 'cli-block';
  if (HUMAN_IDS.has(mascotId)) return 'cinema';
  return 'cartoon';
}

const MOVE_STYLES = new Set(['smooth', 'waddle', 'hop', 'dash']);

export function normalizeBeat(raw = {}, idx = 0, fallbackStart = 0) {
  const mascot = typeof raw.mascot === 'string' && raw.mascot.trim() ? raw.mascot.trim() : 'bip';
  const style =
    typeof raw.style === 'string' && raw.style.trim() ? raw.style.trim() : defaultStyleForMascot(mascot);
  const rawDur = Number(raw.duration);
  const duration = Number.isFinite(rawDur) ? clamp(Math.round(rawDur * 10) / 10, 0.3, 30) : 2.5;
  const rawStart = Number(raw.start);
  const start = Number.isFinite(rawStart) && rawStart >= 0 ? Math.round(rawStart * 100) / 100 : Math.round(fallbackStart * 100) / 100;
  const rawScale = Number(raw.scale);
  const scale = Number.isFinite(rawScale) ? clamp(rawScale, 0.45, 1.65) : 1;
  const rawOx = Number(raw.offsetX);
  const offsetX = Number.isFinite(rawOx) ? clamp(rawOx, -0.75, 0.75) : 0;
  const rawOy = Number(raw.offsetY);
  const offsetY = Number.isFinite(rawOy) ? clamp(rawOy, -0.38, 0.46) : 0;
  const rawToX = Number(raw.toX);
  const toX = raw.toX !== undefined && Number.isFinite(rawToX) ? clamp(rawToX, -0.75, 0.75) : offsetX;
  const rawToY = Number(raw.toY);
  const toY = raw.toY !== undefined && Number.isFinite(rawToY) ? clamp(rawToY, -0.38, 0.46) : offsetY;
  const rawToScale = Number(raw.toScale);
  const toScale = raw.toScale !== undefined && Number.isFinite(rawToScale) ? clamp(rawToScale, 0.45, 1.65) : scale;
  const moveStyle = typeof raw.moveStyle === 'string' && MOVE_STYLES.has(raw.moveStyle) ? raw.moveStyle : 'smooth';

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `beat-${idx + 1}`,
    start,
    duration,
    end: Math.round((start + duration) * 1000) / 1000,
    mascot,
    style,
    expression: typeof raw.expression === 'string' && raw.expression.trim() ? raw.expression.trim() : 'happy',
    prop: typeof raw.prop === 'string' && raw.prop.trim() ? raw.prop.trim() : 'none',
    theme: typeof raw.theme === 'string' && raw.theme.trim() ? raw.theme.trim() : 'kawaii',
    entrance: typeof raw.entrance === 'string' && raw.entrance.trim() ? raw.entrance.trim() : 'pop',
    signText: typeof raw.signText === 'string' ? raw.signText.slice(0, 14) : 'LOCAL',
    caption: typeof raw.caption === 'string' ? raw.caption.trim().slice(0, 110) : '',
    stickerOutline:
      raw.stickerOutline === undefined
        ? !CLI_IDS.has(mascot) && !HUMAN_IDS.has(mascot) && style !== 'cli-block' && style !== 'cinema'
        : Boolean(raw.stickerOutline),
    flipX: Boolean(raw.flipX),
    shadow: raw.shadow !== false,
    autoTalk: Boolean(raw.autoTalk),
    scale,
    offsetX,
    offsetY,
    toX,
    toY,
    toScale,
    moveStyle,
    ...(typeof raw.voiceAudioUrl === 'string' && raw.voiceAudioUrl ? { voiceAudioUrl: raw.voiceAudioUrl } : {}),
    ...(Array.isArray(raw.voiceEnvelope) ? { voiceEnvelope: raw.voiceEnvelope } : {}),
    ...(typeof raw.voiceDuration === 'number' ? { voiceDuration: raw.voiceDuration } : {}),
  };
}

export function normalizeStageClip(raw = {}, idx = 0) {
  const duration = Number.isFinite(Number(raw.duration)) ? clamp(Math.round(Number(raw.duration) * 10) / 10, 0.3, 45) : 4.0;
  const start = Number.isFinite(Number(raw.start)) && Number(raw.start) >= 0 ? Math.round(Number(raw.start) * 100) / 100 : 0;
  const rawX = Number(raw.x);
  const x = Number.isFinite(rawX) ? clamp(rawX, -0.75, 0.75) : 0;
  const rawY = Number(raw.y);
  const y = Number.isFinite(rawY) ? clamp(rawY, -0.42, 0.46) : 0.25;
  const rawToX = Number(raw.toX);
  const toX = raw.toX !== undefined && Number.isFinite(rawToX) ? clamp(rawToX, -0.75, 0.75) : x;
  const rawToY = Number(raw.toY);
  const toY = raw.toY !== undefined && Number.isFinite(rawToY) ? clamp(rawToY, -0.42, 0.46) : y;
  const rawScale = Number(raw.scale);
  const scale = Number.isFinite(rawScale) ? clamp(Math.round(rawScale * 100) / 100, 0.35, 3.6) : 1;
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `stage-${idx + 1}`,
    prop: typeof raw.prop === 'string' && raw.prop.trim() ? raw.prop.trim() : 'mac',
    start,
    duration,
    end: Math.round((start + duration) * 1000) / 1000,
    x,
    y,
    toX,
    toY,
    scale,
    entrance: typeof raw.entrance === 'string' && raw.entrance.trim() ? raw.entrance.trim() : 'pop',
    flipX: Boolean(raw.flipX),
    behindActors: Boolean(raw.behindActors),
    shadow: raw.shadow !== false,
  };
}

export function normalizeFxClip(raw = {}, idx = 0) {
  const duration = Number.isFinite(Number(raw.duration)) ? clamp(Math.round(Number(raw.duration) * 10) / 10, 0.3, 30) : 2.0;
  const start = Number.isFinite(Number(raw.start)) && Number(raw.start) >= 0 ? Math.round(Number(raw.start) * 100) / 100 : 0;
  const volume = Number.isFinite(Number(raw.volume)) ? clamp(Math.round(Number(raw.volume) * 100) / 100, 0, 1.5) : 0.85;
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `fx-${idx + 1}`,
    fx: typeof raw.fx === 'string' && raw.fx.trim() ? raw.fx.trim() : 'explosion',
    start,
    duration,
    end: Math.round((start + duration) * 1000) / 1000,
    muted: Boolean(raw.muted),
    volume,
  };
}

function normalizeClipList(rawClips, forceSequential = false) {
  let cursor = 0;
  const out = [];
  for (let i = 0; i < rawClips.length; i++) {
    const raw = rawClips[i] ?? {};
    const c = normalizeBeat(
      forceSequential ? { ...raw, start: cursor } : raw,
      i,
      cursor
    );
    const fixedStart = forceSequential ? cursor : Math.max(0, c.start);
    const clip = {
      ...c,
      start: Math.round(fixedStart * 1000) / 1000,
      end: Math.round((fixedStart + c.duration) * 1000) / 1000,
    };
    out.push(clip);
    cursor = Math.max(cursor, clip.end);
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * Normalizes both single-track `beats` inputs and multi-track `{ tracks, fxClips, background }` scenarios.
 */
export function normalizeTimeline(input = {}) {
  let rawTracks = [];
  if (Array.isArray(input)) {
    rawTracks = [{ id: 'v1', name: 'V1', clips: input.length ? input : [{ mascot: 'bip' }] }];
  } else if (Array.isArray(input?.tracks) && input.tracks.length > 0) {
    rawTracks = input.tracks.map((tr, i) => ({
      id: typeof tr?.id === 'string' && tr.id.trim() ? tr.id.trim() : `v${i + 1}`,
      name: typeof tr?.name === 'string' && tr.name.trim() ? tr.name.trim() : `V${i + 1}`,
      voiceEngine: typeof tr?.voiceEngine === 'string' ? tr.voiceEngine : undefined,
      voiceId: typeof tr?.voiceId === 'string' ? tr.voiceId : undefined,
      clips: Array.isArray(tr?.clips) ? tr.clips : [],
    }));
  } else {
    const legacy = Array.isArray(input?.beats) && input.beats.length ? input.beats : [{ mascot: 'bip' }];
    rawTracks = [{ id: 'v1', name: 'V1', clips: normalizeClipList(legacy, true) }];
  }

  const tracks = rawTracks.map((tr, i) => {
    const clips = normalizeClipList(tr.clips, false);
    return {
      id: tr.id || `v${i + 1}`,
      name: tr.name || `V${i + 1}`,
      ...(tr.voiceEngine ? { voiceEngine: tr.voiceEngine } : {}),
      ...(tr.voiceId ? { voiceId: tr.voiceId } : {}),
      clips,
    };
  });

  const fxClips = (Array.isArray(input?.fxClips) ? input.fxClips : []).map(normalizeFxClip).sort((a, b) => a.start - b.start);
  const stageClips = (Array.isArray(input?.stageClips) ? input.stageClips : []).map(normalizeStageClip).sort((a, b) => a.start - b.start);

  let maxEnd = 0;
  for (const tr of tracks) {
    for (const c of tr.clips) maxEnd = Math.max(maxEnd, c.end);
  }
  for (const fx of fxClips) maxEnd = Math.max(maxEnd, fx.end);
  for (const sp of stageClips) maxEnd = Math.max(maxEnd, sp.end);

  const totalDuration = Math.max(0.4, Math.round(maxEnd * 1000) / 1000);
  const v1Clips = tracks[0]?.clips ?? [];
  const rawFmt = !Array.isArray(input) && typeof input?.format === 'string' ? input.format.trim() : '';
  const format = VIDEO_FORMAT_IDS.includes(rawFmt) ? rawFmt : '16:9';

  return {
    version: 2,
    title: typeof input?.title === 'string' && input.title.trim() ? input.title.trim().slice(0, 80) : 'Mon Scénario',
    loop: Array.isArray(input) ? true : input?.loop !== false,
    format,
    background: typeof input?.background === 'string' && input.background.trim() ? input.background.trim() : 'transparent',
    tracks,
    fxClips,
    stageClips,
    music: Array.isArray(input) ? normalizeMusicTrack() : normalizeMusicTrack(input?.music),
    // Keep `beats` alias on primary track V1 for clean backwards compatibility
    beats: v1Clips,
    totalDuration,
  };
}

/**
 * Splits a clip on the given track at timestamp `t` (keeping both halves >= 0.3s).
 */
export function splitTimelineBeatAt(timelineInput, t = 0, trackIdx = 0) {
  const norm = normalizeTimeline(timelineInput);
  const loopT = norm.totalDuration > 0 ? clamp(t, 0, norm.totalDuration) : 0;
  const track = norm.tracks[trackIdx] ?? norm.tracks[0];
  if (!track) return null;

  let hitIdx = -1;
  for (let i = 0; i < track.clips.length; i++) {
    const c = track.clips[i];
    if (loopT >= c.start && loopT <= c.end) {
      hitIdx = i;
      break;
    }
  }
  if (hitIdx < 0) return null;
  const target = track.clips[hitIdx];
  const leftDur = Math.round((loopT - target.start) * 10) / 10;
  const rightDur = Math.round((target.duration - leftDur) * 10) / 10;
  if (leftDur < 0.3 || rightDur < 0.3) return null;

  const firstHalf = normalizeBeat({ ...target, duration: leftDur }, hitIdx, target.start);
  const secondHalf = normalizeBeat(
    {
      ...target,
      id: `${target.id}-cut-${Date.now().toString(36)}`,
      start: Math.round((target.start + leftDur) * 100) / 100,
      duration: rightDur,
      entrance: 'none',
      voiceAudioUrl: undefined,
      voiceEnvelope: undefined,
    },
    hitIdx + 1,
    target.start + leftDur
  );

  const nextTracks = norm.tracks.map((tr, i) => {
    if (i !== (trackIdx < norm.tracks.length ? trackIdx : 0)) return tr;
    const nextClips = [...tr.clips];
    nextClips.splice(hitIdx, 1, firstHalf, secondHalf);
    return { ...tr, clips: nextClips };
  });

  return {
    timeline: normalizeTimeline({ ...norm, tracks: nextTracks }),
    splitBeatIndex: hitIdx + 1,
  };
}

function envelopeRmsAt(envelope, localT) {
  if (!Array.isArray(envelope) || envelope.length === 0) return null;
  const idx = Math.floor(localT * 30);
  if (idx < 0 || idx >= envelope.length) return 0;
  return clamp(Number(envelope[idx]) || 0, 0, 1);
}

/**
 * Evaluates every active actor track and active FX clip at timestamp `t`.
 */
export function evaluateScene(timelineInput, t = 0, opts = {}) {
  const norm = normalizeTimeline(timelineInput);
  const loop = opts.loop !== undefined ? Boolean(opts.loop) : norm.loop;
  const total = norm.totalDuration;

  let evalT = Number.isFinite(t) ? Math.max(0, t) : 0;
  if (loop && total > 0) {
    evalT = ((evalT % total) + total) % total;
  } else {
    evalT = Math.min(evalT, total);
  }

  const activeActors = [];
  for (let ti = 0; ti < norm.tracks.length; ti++) {
    const tr = norm.tracks[ti];
    let hitIdx = -1;
    for (let ci = 0; ci < tr.clips.length; ci++) {
      const c = tr.clips[ci];
      const isLast = ci === tr.clips.length - 1;
      if (evalT >= c.start && (evalT < c.end || (isLast && Math.abs(evalT - c.end) < 0.001))) {
        hitIdx = ci;
        break;
      }
    }
    if (hitIdx < 0) continue;

    const clip = tr.clips[hitIdx];
    const prevClip = hitIdx > 0 ? tr.clips[hitIdx - 1] : null;
    const localT = clamp(evalT - clip.start, 0, clip.duration);

    const contiguousPrev = Boolean(prevClip && Math.abs(prevClip.end - clip.start) < 0.06 && prevClip.mascot === clip.mascot);
    const canTween = contiguousPrev && (clip.entrance === 'none' || clip.entrance === 'pop');
    const tweenU = canTween ? easeOutCubic(localT / 0.36) : 1;
    const baseX = canTween ? lerp(prevClip.toX ?? prevClip.offsetX, clip.offsetX, tweenU) : clip.offsetX;
    const baseY = canTween ? lerp(prevClip.toY ?? prevClip.offsetY, clip.offsetY, tweenU) : clip.offsetY;
    const baseScale = canTween ? lerp(prevClip.toScale ?? prevClip.scale, clip.scale, tweenU) : clip.scale;

    const progress = clip.duration > 0 ? clamp(localT / clip.duration, 0, 1) : 1;
    const hasPath =
      Math.abs((clip.toX ?? clip.offsetX) - clip.offsetX) > 0.005 ||
      Math.abs((clip.toY ?? clip.offsetY) - clip.offsetY) > 0.005 ||
      Math.abs((clip.toScale ?? clip.scale) - clip.scale) > 0.005;
    const moveStyle = clip.moveStyle ?? 'smooth';
    const pathU = hasPath
      ? moveStyle === 'dash'
        ? easeOutCubic(clamp(progress * 1.25))
        : moveStyle === 'smooth'
          ? easeOutCubic(progress)
          : progress
      : 0;
    const offsetX = hasPath ? lerp(baseX, clip.toX ?? clip.offsetX, pathU) : baseX;
    const offsetY = hasPath ? lerp(baseY, clip.toY ?? clip.offsetY, pathU) : baseY;
    const scale = hasPath ? lerp(baseScale, clip.toScale ?? clip.scale, pathU) : baseScale;

    let walkBobY = 0;
    let walkRot = 0;
    let travelFlipX = clip.flipX;
    const dxTravel = (clip.toX ?? clip.offsetX) - clip.offsetX;
    if (hasPath) {
      if (moveStyle === 'waddle') {
        walkBobY = -Math.abs(Math.sin(localT * 13)) * 11;
        walkRot = Math.sin(localT * 13) * 0.12;
        if (Math.abs(dxTravel) > 0.12) travelFlipX = dxTravel < 0;
      } else if (moveStyle === 'hop') {
        walkBobY = -Math.abs(Math.sin(localT * 7.5)) * 28;
        walkRot = Math.cos(localT * 7.5) * 0.09;
        if (Math.abs(dxTravel) > 0.12) travelFlipX = dxTravel < 0;
      } else if (moveStyle === 'dash') {
        walkBobY = -Math.abs(Math.sin(localT * 18)) * 9;
        walkRot = dxTravel >= 0 ? 0.13 : -0.13;
        if (Math.abs(dxTravel) > 0.12) travelFlipX = dxTravel < 0;
      }
    }

    const bubbleScale = clip.caption ? Math.max(0.01, easeOutBack(clamp(localT / 0.24, 0, 1), 1.35)) : 0;

    // Prefer per-clip voice envelope (TTS), then global microphone/audio RMS for V1; inner thoughts (💭) keep lips closed
    const isInnerThought = Boolean(clip.caption && clip.caption.trim().startsWith('💭'));
    const clipEnv = envelopeRmsAt(clip.voiceEnvelope, localT);
    const rms = isInnerThought
      ? 0
      : clipEnv !== null
        ? clipEnv
        : ti === 0 && opts.speechRms != null
          ? opts.speechRms
          : undefined;

    activeActors.push({
      trackIndex: ti,
      trackId: tr.id,
      clipIndex: hitIdx,
      beatIndex: hitIdx,
      beat: clip,
      clip,
      localT,
      progress,
      offsetX,
      offsetY,
      scale,
      bubbleScale,
      spec: {
        mascot: clip.mascot,
        style: clip.style,
        expression: clip.expression,
        prop: clip.prop,
        theme: clip.theme,
        entrance: clip.entrance,
        signText: clip.signText,
        stickerOutline: clip.stickerOutline,
        flipX: travelFlipX,
        shadow: clip.shadow,
        autoTalk: isInnerThought || clipEnv !== null ? false : clip.autoTalk,
        ...(walkBobY !== 0 ? { walkBobY } : {}),
        ...(walkRot !== 0 ? { walkRot } : {}),
        ...(opts.lookX !== undefined ? { lookX: opts.lookX } : {}),
        ...(opts.lookY !== undefined ? { lookY: opts.lookY } : {}),
        ...(rms !== undefined ? { speechRms: rms } : {}),
      },
    });
  }

  const activeFx = norm.fxClips
    .filter((fx) => evalT >= fx.start && evalT <= fx.end)
    .map((fx) => ({
      ...fx,
      localT: clamp(evalT - fx.start, 0, fx.duration),
    }));

  const activeStageProps = norm.stageClips
    .filter((sp) => evalT >= sp.start && evalT <= sp.end)
    .map((sp) => ({
      ...sp,
      localT: clamp(evalT - sp.start, 0, sp.duration),
    }));

  const primary = activeActors[0] ?? null;

  return {
    timeline: norm,
    time: evalT,
    totalDuration: total,
    activeActors,
    activeFx,
    activeStageProps,
    beatIndex: primary?.clipIndex ?? 0,
    beat: primary?.clip ?? norm.tracks[0]?.clips[0] ?? normalizeBeat(),
    localT: primary?.localT ?? 0,
    progress: primary?.progress ?? 0,
    offsetX: primary?.offsetX ?? 0,
    offsetY: primary?.offsetY ?? 0,
    scale: primary?.scale ?? 1,
    bubbleScale: primary?.bubbleScale ?? 0,
    spec: primary?.spec ?? {},
  };
}

// Keep `evaluateTimeline` exported cleanly as alias to `evaluateScene`
export const evaluateTimeline = evaluateScene;

function wrapLines(text, maxCharsPerLine = 26, maxLines = 2) {
  const words = text.trim().split(/\s+/);
  const lines = [];
  let current = '';
  for (const w of words) {
    const next = current ? `${current} ${w}` : w;
    if (next.length > maxCharsPerLine && current) {
      lines.push(current);
      current = w;
      if (lines.length >= maxLines) break;
    } else {
      current = next;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, maxCharsPerLine - 1)}…`;
  }
  return lines;
}

function fillRoundedPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, rad);
  } else {
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
  }
  ctx.closePath();
}

export function drawSpeechBubble(ctx, actorEval, layout = {}) {
  const caption = actorEval?.beat?.caption;
  if (!caption) return;

  const width = layout.width ?? ctx.canvas?.width ?? 680;
  const height = layout.height ?? ctx.canvas?.height ?? 680;
  const cx = layout.cx ?? width / 2;
  const charTop = layout.charTop ?? height * 0.22;
  const themeData = resolvePalette(actorEval.beat.theme, actorEval.beat.mascot, actorEval.beat.style);
  const isCli = actorEval.beat.style === 'cli-block';
  const isCinema = actorEval.beat.style === 'cinema' || HUMAN_IDS.has(actorEval.beat.mascot);
  const isThought = caption.startsWith('💭');
  const cleanCaption = isThought ? caption.replace(/^💭\s*/, '') : caption;

  const multiActor = Boolean(layout.compact);
  const portrait = Boolean(layout.portrait);
  const fontSize = Math.max(
    12,
    Math.round(
      Math.min(width, height) *
        (isCinema
          ? portrait
            ? 0.028
            : 0.025
          : portrait
            ? multiActor
              ? 0.028
              : 0.036
            : multiActor
              ? 0.025
              : 0.031)
    )
  );
  const lineHeight = Math.round(fontSize * 1.28);
  const displayPrefix = isCli ? '> ' : '';
  const maxChars = isCinema ? (multiActor ? 34 : 44) : multiActor ? 22 : portrait ? 25 : isCli ? 34 : 30;
  const maxLines = isCinema || portrait ? 3 : 2;
  const lines = wrapLines(`${displayPrefix}${cleanCaption}`, maxChars, maxLines);

  ctx.save();
  ctx.font = isCli
    ? `700 ${fontSize}px "Cascadia Code", Consolas, monospace`
    : isThought
      ? `italic 600 ${fontSize}px "Segoe UI", system-ui, sans-serif`
      : `${isCinema ? 600 : 800} ${fontSize}px "Segoe UI", system-ui, sans-serif`;

  const measure = (str) =>
    typeof ctx.measureText === 'function' ? ctx.measureText(str).width : str.length * fontSize * 0.56;
  const maxTextW = Math.max(...lines.map(measure), fontSize * 3);
  const padX = Math.round(fontSize * 0.85);
  const padY = Math.round(fontSize * 0.5);
  const boxW = Math.min(multiActor ? width * 0.52 : width - 32, maxTextW + padX * 2);
  const boxH = lines.length * lineHeight + padY * 2;
  const tailH = Math.round(fontSize * 0.45);

  const boxX = clamp(cx - boxW / 2, 12, width - boxW - 12);
  const rawBottom = Math.max(boxH + 12, charTop - tailH - 4);
  const boxY = clamp(rawBottom - boxH, 10, height - boxH - tailH - 20);
  const tailTipX = clamp(cx, boxX + 16, boxX + boxW - 16);
  const radius = isCli ? 6 : isThought ? 20 : isCinema ? 10 : 15;

  const bubbleBg = isCli
    ? 'rgba(13, 10, 24, 0.94)'
    : isCinema
      ? isThought
        ? 'rgba(17, 24, 39, 0.90)'
        : 'rgba(11, 15, 28, 0.94)'
      : 'rgba(255, 255, 255, 0.97)';
  const bubbleBorder = isCli
    ? themeData.colors.primary
    : isCinema
      ? actorEval.beat.mascot === 'nova'
        ? '#38BDF8'
        : isThought
          ? '#94A3B8'
          : '#F59E0B'
      : themeData.theme.ink;
  const bubbleText = isCli || isCinema ? '#F8FAFC' : themeData.theme.ink;

  ctx.translate(tailTipX, boxY + boxH + tailH);
  ctx.scale(actorEval.bubbleScale, actorEval.bubbleScale);
  ctx.translate(-tailTipX, -(boxY + boxH + tailH));

  ctx.shadowColor = 'rgba(8, 5, 18, 0.34)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;

  ctx.fillStyle = bubbleBg;
  fillRoundedPath(ctx, boxX, boxY, boxW, boxH, radius);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = isCli || isCinema ? 1.8 : 2.4;
  ctx.strokeStyle = bubbleBorder;
  if (isThought) ctx.setLineDash([5, 3]);
  fillRoundedPath(ctx, boxX, boxY, boxW, boxH, radius);
  ctx.stroke();
  if (isThought) ctx.setLineDash([]);

  if (isThought) {
    // Floating thought droplets leading down toward the character's head
    for (const [dy, r] of [
      [tailH * 0.35, 4.2],
      [tailH * 0.95, 2.7],
    ]) {
      ctx.beginPath();
      ctx.arc(tailTipX, boxY + boxH + dy, r, 0, Math.PI * 2);
      ctx.fillStyle = bubbleBg;
      ctx.fill();
      ctx.strokeStyle = bubbleBorder;
      ctx.stroke();
    }
  } else {
    const tailBaseY = boxY + boxH - 1.5;
    ctx.beginPath();
    ctx.moveTo(tailTipX - 7, tailBaseY);
    ctx.lineTo(tailTipX, boxY + boxH + tailH);
    ctx.lineTo(tailTipX + 7, tailBaseY);
    ctx.closePath();
    ctx.fillStyle = bubbleBg;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(tailTipX - 7, tailBaseY + 1);
    ctx.lineTo(tailTipX, boxY + boxH + tailH);
    ctx.lineTo(tailTipX + 7, tailBaseY + 1);
    ctx.strokeStyle = bubbleBorder;
    ctx.stroke();
  }

  ctx.fillStyle = bubbleText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const textStartY = boxY + padY + lineHeight / 2;
  const textCx = boxX + boxW / 2;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], textCx, textStartY + i * lineHeight);
  }
  ctx.restore();
}

/**
 * Draws the entire composed frame: designed backdrop, back FX, all active character tracks,
 * per-actor speech bubbles, and foreground FX (explosion, rain, sparkles, fire).
 */
export function renderScenarioCanvas(ctx, drawMascotFn, timelineInput, t = 0, opts = {}) {
  const width = opts.width ?? ctx.canvas?.width ?? 680;
  const height = opts.height ?? ctx.canvas?.height ?? 680;
  const evalState = evaluateScene(timelineInput, t, opts);

  const { sx, sy } = computeSceneShake(evalState.activeFx, width, height);
  ctx.save();
  if (sx !== 0 || sy !== 0) ctx.translate(sx, sy);

  // 1. The app's own backdrop (an imported video) when it has one, else the designed
  // background, cropped to the format (never stretched)
  const ownBackdrop = typeof opts.drawBackdrop === 'function' && opts.drawBackdrop(ctx, width, height, evalState.time);
  if (!ownBackdrop) drawSceneBackgroundCropped(ctx, evalState.timeline.background, evalState.time, width, height);

  // 2. Background FX layer & behind-actors independent props
  for (const fxClip of evalState.activeFx) {
    drawSceneFxClip(ctx, fxClip, 'back', width, height);
  }
  for (const stageProp of evalState.activeStageProps ?? []) {
    if (stageProp.behindActors) drawStageProp(ctx, stageProp, width, height);
  }

  // 3. Actors sorted back-to-front by vertical floor position (so bottom runners scurry cleanly in front)
  const multi = evalState.activeActors.length > 1;
  const portrait = height > width * 1.15;
  const simultaneousCaptions = evalState.activeActors.filter((a) => Boolean(a.beat.caption)).length;
  const hasCaptions = simultaneousCaptions > 0;
  const actorPositions = [];

  for (const actor of evalState.activeActors) {
    const scaleFactor = portrait && multi ? 0.56 : hasCaptions ? 0.68 : 0.8;
    const baseSize = Math.min(width, height) * scaleFactor * actor.scale;
    const rawCx = width * 0.5 + actor.offsetX * width;
    const isTravelRunner =
      Math.abs((actor.clip.toX ?? actor.clip.offsetX) - actor.clip.offsetX) > 0.25 ||
      Math.abs(actor.offsetX) > 0.45;
    const cx = portrait && !isTravelRunner ? clamp(rawCx, baseSize * 0.34, width - baseSize * 0.34) : rawCx;
    const cy = portrait
      ? height * (hasCaptions ? 0.62 : 0.56) + actor.offsetY * height * 0.65
      : height * (hasCaptions ? 0.58 : 0.52) + actor.offsetY * height;

    actorPositions.push({ actor, cx, cy, baseSize, charTop: cy - baseSize * 0.4 });
  }

  const drawSorted = [...actorPositions].sort((a, b) => a.cy - b.cy);
  for (const item of drawSorted) {
    drawMascotFn(
      ctx,
      {
        ...item.actor.spec,
        x: item.cx,
        y: item.cy,
        size: item.baseSize,
      },
      item.actor.localT
    );
  }

  for (const stageProp of evalState.activeStageProps ?? []) {
    if (!stageProp.behindActors) drawStageProp(ctx, stageProp, width, height);
  }

  for (const item of actorPositions) {
    if (item.actor.beat.caption) {
      drawSpeechBubble(ctx, item.actor, {
        width,
        height,
        cx: item.cx,
        charTop: item.charTop,
        compact: simultaneousCaptions > 1,
        portrait,
      });
    }
  }

  // 4. Foreground FX layer (explosion bomb & blast, raindrops, snow, fire, sparkles)
  for (const fxClip of evalState.activeFx) {
    drawSceneFxClip(ctx, fxClip, 'front', width, height);
  }

  ctx.restore();
  return evalState;
}

export function serializeTimelineJson(timelineInput) {
  const norm = normalizeTimeline(timelineInput);
  return JSON.stringify(
    {
      version: 2,
      title: norm.title,
      loop: norm.loop,
      ...(norm.format !== '16:9' ? { format: norm.format } : {}),
      background: norm.background,
      tracks: norm.tracks.map((tr) => ({
        id: tr.id,
        name: tr.name,
        ...(tr.voiceEngine ? { voiceEngine: tr.voiceEngine } : {}),
        ...(tr.voiceId ? { voiceId: tr.voiceId } : {}),
        clips: tr.clips.map(({ end: _e, voiceAudioUrl: _u, ...rest }) => rest),
      })),
      fxClips: norm.fxClips.map(({ end: _e, ...rest }) => rest),
      ...(norm.stageClips.length > 0 ? { stageClips: norm.stageClips.map(({ end: _e, ...rest }) => rest) } : {}),
      ...(norm.music.trackId !== 'none' ? { music: norm.music } : {}),
    },
    null,
    2
  );
}

export function parseTimelineJson(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(String(rawText ?? ''));
  } catch {
    throw new Error('INVALID_TIMELINE_JSON');
  }
  const hasTracks = Array.isArray(parsed?.tracks) && parsed.tracks.some((tr) => Array.isArray(tr?.clips) && tr.clips.length > 0);
  const hasBeats = Array.isArray(parsed) ? parsed.length > 0 : Array.isArray(parsed?.beats) && parsed.beats.length > 0;
  if (!hasTracks && !hasBeats) {
    throw new Error('TIMELINE_EMPTY_BEATS');
  }
  return normalizeTimeline(parsed);
}

export function serializeScenarioSnippet(timelineInput) {
  const norm = normalizeTimeline(timelineInput);
  return `import { drawScenarioFrame } from './tools/mascot-lib/src/index.mjs';

const scenario = ${serializeTimelineJson(norm)};

// Render any timestamp t (supports multiple actor tracks, FX clips, and backgrounds):
drawScenarioFrame(ctx, scenario, t, { width: canvas.width, height: canvas.height });`;
}
