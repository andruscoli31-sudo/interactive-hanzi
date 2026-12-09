import { describe, it, expect } from 'vitest';
import {
  MODES,
  layersFor,
  setCustomLayer,
  normalizePrefs,
  createReaderPrefs,
  READER_KEY,
  DEFAULT_PREFS,
} from '../src/media/modes.js';

const store = (init = {}) => {
  const d = { ...init };
  return { d, getItem: (k) => d[k] ?? null, setItem: (k, v) => (d[k] = v) };
};

describe('le quattro modalità di lettura', () => {
  it('sono quattro, nell’ordine del brief', () => {
    expect(MODES).toEqual(['immersione', 'supporto', 'completa', 'personalizzata']);
  });
  it('Immersione: solo cinese', () => {
    expect(layersFor('immersione')).toEqual({ zh: true, py: false, tr: false });
  });
  it('Supporto: cinese e pinyin', () => {
    expect(layersFor('supporto')).toEqual({ zh: true, py: true, tr: false });
  });
  it('Completa: cinese, pinyin e traduzione', () => {
    expect(layersFor('completa')).toEqual({ zh: true, py: true, tr: true });
  });
  it('Personalizzata: livelli indipendenti', () => {
    expect(layersFor('personalizzata', { zh: false, py: true, tr: true })).toEqual({
      zh: false,
      py: true,
      tr: true,
    });
    expect(layersFor('personalizzata', { zh: true, py: false, tr: true })).toEqual({
      zh: true,
      py: false,
      tr: true,
    });
  });
  it('le modalità fisse ignorano i livelli personalizzati', () => {
    expect(layersFor('immersione', { zh: true, py: true, tr: true }).py).toBe(false);
  });
});

describe('livelli personalizzati', () => {
  it('ogni livello si cambia da solo', () => {
    const c = setCustomLayer({ zh: true, py: true, tr: false }, 'tr', true);
    expect(c).toEqual({ zh: true, py: true, tr: true });
  });
  it('non si può spegnere l’ultimo livello rimasto', () => {
    const c = { zh: false, py: true, tr: false };
    expect(setCustomLayer(c, 'py', false)).toEqual(c);
  });
});

describe('preferenze', () => {
  it('valori predefiniti sensati per A1–A2', () => {
    expect(DEFAULT_PREFS).toMatchObject({ mode: 'completa', placement: 'sopra', size: 'md' });
  });
  it('normalizePrefs scarta valori non validi', () => {
    expect(normalizePrefs({ mode: 'boh', placement: 'x', size: 9, custom: { zh: 'sì' } })).toEqual(
      normalizePrefs(null),
    );
    expect(normalizePrefs({ custom: { zh: false, py: false, tr: false } }).custom).toEqual(
      DEFAULT_PREFS.custom,
    );
  });
  it('si salvano e si rileggono nel dispositivo', () => {
    const s = store();
    const p = createReaderPrefs(s);
    p.update({ mode: 'immersione', placement: 'tocco', size: 'lg' });
    expect(JSON.parse(s.d[READER_KEY])).toMatchObject({
      mode: 'immersione',
      placement: 'tocco',
      size: 'lg',
    });
    expect(createReaderPrefs(s).get()).toMatchObject({
      mode: 'immersione',
      placement: 'tocco',
      size: 'lg',
    });
  });
  it('JSON corrotto o storage che lancia errori: nessuna eccezione', () => {
    expect(createReaderPrefs(store({ [READER_KEY]: '{rotto' })).get().mode).toBe('completa');
    const broken = {
      getItem() {
        throw new Error('x');
      },
      setItem() {
        throw new Error('y');
      },
    };
    const p = createReaderPrefs(broken);
    expect(() => p.update({ mode: 'supporto' })).not.toThrow();
    expect(p.get().mode).toBe('supporto'); // resta in memoria
  });
});
