import { describe, it, expect } from 'vitest';
import { createSheet } from '../src/feed/sheet.js';
import { createFeedApi } from '../src/feed/api.js';

const btn = () => ({
  expanded: null,
  focused: 0,
  setAttribute(k, v) {
    if (k === 'aria-expanded') this.expanded = v;
  },
  focus() {
    this.focused += 1;
  },
});
function setup() {
  const plus = btn();
  const tools = btn();
  const panel = { hidden: true };
  const input = { focused: 0 };
  const sheet = createSheet({
    panel,
    primary: plus,
    triggers: [plus, tools],
    focusFirst: () => (input.focused += 1),
  });
  return { sheet, plus, tools, panel, input };
}

describe('pannello «Nuova fonte RSS»', () => {
  it('si apre dal «+»: visibile, aria-expanded su entrambi i tasti, focus sul campo indirizzo', () => {
    const { sheet, plus, tools, panel, input } = setup();
    sheet.open(plus);
    expect(panel.hidden).toBe(false);
    expect(sheet.isOpen).toBe(true);
    expect([plus.expanded, tools.expanded]).toEqual(['true', 'true']);
    expect(input.focused).toBe(1);
  });
  it('Annulla (close) lo chiude e riporta il focus sul «+»', () => {
    const { sheet, plus, panel } = setup();
    sheet.open(plus);
    sheet.close();
    expect(panel.hidden).toBe(true);
    expect(plus.expanded).toBe('false');
    expect(plus.focused).toBe(1);
  });
  it('Esc lo chiude e riporta il focus; altri tasti o pannello chiuso: niente', () => {
    const { sheet, plus } = setup();
    let prevented = 0;
    const key = (k) => ({ key: k, preventDefault: () => (prevented += 1) });
    sheet.onKey(key('Escape')); // chiuso: nessun effetto
    expect([prevented, plus.focused]).toEqual([0, 0]);
    sheet.open();
    sheet.onKey(key('a'));
    expect(sheet.isOpen).toBe(true);
    sheet.onKey(key('Escape'));
    expect(sheet.isOpen).toBe(false);
    expect([prevented, plus.focused]).toEqual([1, 1]);
  });
  it('aperto da «Aggiungi fonte RSS» il focus torna a quel tasto; toggle apre e chiude', () => {
    const { sheet, plus, tools } = setup();
    sheet.toggle(tools);
    expect(sheet.isOpen).toBe(true);
    sheet.toggle(tools);
    expect(sheet.isOpen).toBe(false);
    expect([tools.focused, plus.focused]).toEqual([1, 0]);
  });
});

describe('messaggi di errore dell’aggiunta di una fonte', () => {
  const cfg = { feedUrl: 'https://x.supabase.co/functions/v1/feed', anonKey: 'sb_publishable_x' };
  const json = (status, body) => async () => new Response(JSON.stringify(body), { status });
  const msg = (api) =>
    api.feed('https://e.cn/rss').then(
      () => null,
      (e) => ({ code: e.code, message: e.message }),
    );

  it('not_deployed (404 del gateway)', async () => {
    expect(
      await msg(createFeedApi({ config: cfg, fetchFn: json(404, { code: 'NOT_FOUND' }) })),
    ).toEqual({
      code: 'not_deployed',
      message:
        'La funzione dei feed non è ancora pubblicata su Supabase. Vedi Impostazioni › Dettagli da affinare, voce A1.',
    });
  });
  it('unauthorized (401 e 403)', async () => {
    const expected = {
      code: 'unauthorized',
      message:
        'La chiave pubblica non è valida. Controllala in Impostazioni › Account e sincronizzazione, poi salva. Vedi Dettagli da affinare, voce A2.',
    };
    expect(await msg(createFeedApi({ config: cfg, fetchFn: json(401, {}) }))).toEqual(expected);
    expect(await msg(createFeedApi({ config: cfg, fetchFn: json(403, {}) }))).toEqual(expected);
  });
  it('not_configured (chiave assente)', async () => {
    expect(
      await msg(createFeedApi({ config: { ...cfg, anonKey: '' }, fetchFn: json(200, {}) })),
    ).toEqual({
      code: 'not_configured',
      message: 'Inserisci la chiave pubblica in Impostazioni › Account e sincronizzazione.',
    });
  });
  it('network (rete in errore, ma online)', async () => {
    const fetchFn = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await msg(createFeedApi({ config: cfg, fetchFn, isOnline: () => true }))).toEqual({
      code: 'network',
      message: 'Non riesco a raggiungere il servizio. Controlla la connessione e riprova.',
    });
  });
  it('not_a_feed', async () => {
    const fetchFn = json(422, { ok: false, error: 'not_a_feed' });
    expect(await msg(createFeedApi({ config: cfg, fetchFn }))).toEqual({
      code: 'not_a_feed',
      message:
        'Questo indirizzo non sembra un feed RSS o Atom. Prova a incollare l’indirizzo del feed, non della pagina.',
    });
  });
  it('indirizzo http rifiutato dalla funzione: il messaggio spiega il motivo', async () => {
    const fetchFn = json(400, { ok: false, error: 'unsafe_url', message: 'Porta non ammessa.' });
    const r = await msg(createFeedApi({ config: cfg, fetchFn }));
    expect(r.code).toBe('unsafe_url');
    expect(r.message).toBe('Questo indirizzo non è ammesso. Porta non ammessa.');
  });
});
