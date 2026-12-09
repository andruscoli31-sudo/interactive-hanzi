import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseSubtitles, formatTime } from '../src/media/subtitles.js';

describe('SRT', () => {
  const srt = '1\n00:00:01,500 --> 00:00:03,000\n你好\n\n2\n00:00:03,500 --> 00:00:05,000\n再见\n';
  it('legge tempi (con virgola) e testo', () => {
    const { format, cues, warnings } = parseSubtitles(srt);
    expect(format).toBe('srt');
    expect(warnings).toEqual([]);
    expect(cues.map((c) => [c.start, c.end, c.text])).toEqual([
      [1500, 3000, '你好'],
      [3500, 5000, '再见'],
    ]);
    expect(cues.map((c) => c.id)).toEqual(['s0', 's1']);
  });
  it('gestisce BOM, CRLF e righe vuote con spazi', () => {
    const { cues } = parseSubtitles(
      '﻿' + srt.replace(/\n/g, '\r\n').replace('\r\n\r\n', '\r\n  \r\n'),
    );
    expect(cues).toHaveLength(2);
    expect(cues[0].text).toBe('你好');
  });
  it('file bilingue: righe senza cinese → translation', () => {
    const { cues } = parseSubtitles('1\n00:00:00,000 --> 00:00:02,000\n你好！\nCiao!\n');
    expect(cues[0]).toMatchObject({ text: '你好！', translation: 'Ciao!' });
  });
  it('più righe cinesi si uniscono senza spazio; tag e etichette ASS vengono tolti', () => {
    const { cues } = parseSubtitles(
      '1\n00:00:00,000 --> 00:00:02,000\n{\\an8}<i>我们</i>去\n<b>银行</b>\n',
    );
    expect(cues[0].text).toBe('我们去银行');
  });
  it('ordina le cue fuori ordine e rinumera', () => {
    const { cues } = parseSubtitles(
      '2\n00:00:05,000 --> 00:00:06,000\n后\n\n1\n00:00:01,000 --> 00:00:02,000\n前\n',
    );
    expect(cues.map((c) => c.text)).toEqual(['前', '后']);
    expect(cues.map((c) => c.index)).toEqual([0, 1]);
  });
  it('blocchi senza tempi o cue vuote: ignorati con avviso, nessuna eccezione', () => {
    const { cues, warnings } = parseSubtitles(
      'rumore\n\n1\n00:00:01,000 --> 00:00:02,000\n\n\n2\n00:00:03,000 --> 00:00:04,000\nok\n',
    );
    expect(cues).toHaveLength(1);
    expect(warnings).toHaveLength(2);
  });
  it('fine non valida: corretta e segnalata', () => {
    const { cues, warnings } = parseSubtitles(
      '1\n00:00:05,000 --> 00:00:05,000\nA\n\n2\n00:00:06,000 --> 00:00:07,000\nB\n',
    );
    expect(cues[0].end).toBe(6000);
    expect(warnings.length).toBe(1);
  });
  it('input vuoto, nullo o non sottotitoli → nessuna cue', () => {
    for (const v of ['', null, undefined, 'solo testo']) expect(parseSubtitles(v).cues).toEqual([]);
  });
});

describe('WebVTT', () => {
  const vtt = `WEBVTT - titolo

NOTE commento
da ignorare

STYLE
::cue { color: red }

intro
00:01.250 --> 00:03.000 align:start position:0%
<c.yellow>你好</c.yellow>

01:00:00.5 --> 01:00:02.000
再见
`;
  it('legge mm:ss.mmm, ore opzionali, impostazioni, identificatori; salta NOTE e STYLE', () => {
    const { format, cues, warnings } = parseSubtitles(vtt);
    expect(format).toBe('vtt');
    expect(warnings).toEqual([]);
    expect(cues.map((c) => [c.start, c.end, c.text])).toEqual([
      [1250, 3000, '你好'],
      [3600500, 3602000, '再见'],
    ]);
  });
});

describe('formatTime', () => {
  it('mm:ss e h:mm:ss', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(65_900)).toBe('1:05');
    expect(formatTime(3_725_000)).toBe('1:02:05');
    expect(formatTime(-5)).toBe('0:00');
  });
});

describe('file di prova', () => {
  it('demo/lezione.srt: 7 cue bilingui in ordine', () => {
    const { cues, warnings } = parseSubtitles(readFileSync('demo/lezione.srt', 'utf8'));
    expect(warnings).toEqual([]);
    expect(cues).toHaveLength(7);
    expect(cues.every((c) => c.translation && c.start < c.end)).toBe(true);
    expect(cues.every((c, i) => i === 0 || c.start >= cues[i - 1].end)).toBe(true);
  });
});
