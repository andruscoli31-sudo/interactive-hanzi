// Genera demo/lezione.wav: 35 s di audio di prova (WAV 8 kHz, 8 bit, mono) con un bip all'inizio
// di ogni cue di demo/lezione.srt, così la sincronizzazione si sente. Deterministico, nessun contenuto di terzi.
// Uso: node scripts/make-demo-audio.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { parseSubtitles } from '../src/media/subtitles.js';

const RATE = 8000;
const SECONDS = 35;
const { cues } = parseSubtitles(readFileSync('demo/lezione.srt', 'utf8'));
const samples = new Uint8Array(RATE * SECONDS).fill(128); // silenzio

cues.forEach((cue, i) => {
  const freq = 440 + i * 70; // un'altezza diversa per frase
  const from = Math.round((cue.start / 1000) * RATE);
  const length = Math.round(0.25 * RATE);
  for (let n = 0; n < length; n++) {
    const fade = Math.min(1, n / 80, (length - n) / 80); // senza click
    samples[from + n] = 128 + Math.round(Math.sin((2 * Math.PI * freq * n) / RATE) * 70 * fade);
  }
});

const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + samples.length, 4);
header.write('WAVEfmt ', 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20); // PCM
header.writeUInt16LE(1, 22); // mono
header.writeUInt32LE(RATE, 24);
header.writeUInt32LE(RATE, 28); // byte/s
header.writeUInt16LE(1, 32);
header.writeUInt16LE(8, 34);
header.write('data', 36);
header.writeUInt32LE(samples.length, 40);
writeFileSync('demo/lezione.wav', Buffer.concat([header, Buffer.from(samples)]));
console.log(`demo/lezione.wav: ${cues.length} bip, ${SECONDS} s`);
