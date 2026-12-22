// Contratto del ponte provato sull'esempio comune ai due repository. File IDENTICO nei due repository.
import { afterEach, describe, expect, it } from 'vitest';
import esempio from './contratto.prova.json';
import {
  daDecidere,
  leggiArrivo,
  linkContenuto,
  linkInArrivo,
  linkLemma,
  linkParola,
  raggruppa,
  ritornoValido,
  statoInvio,
  ultimeRicevute,
} from './contratto';
import type { Arrivo, Ricevuta, StatoLemma } from './contratto';
import { Ponte } from './deposito';

const arrivi = esempio.arrivi as Arrivo[];
const ricevute = esempio.ricevute as Ricevuta[];
describe('contratto del ponte, versione 1', () => {
  it('un arrivo valido passa il controllo senza cambiare', () => {
    for (const a of arrivi) expect(leggiArrivo(a)).toEqual(a);
  });
  it('gli arrivi non validi si ignorano', () => {
    for (const a of esempio.nonValidi) expect(leggiArrivo(a)).toBeNull();
  });
  it('un link non http non passa', () => {
    expect(
      leggiArrivo({ ...arrivi[0], fonte: { ...arrivi[0].fonte, url: 'javascript:alert(1)' } })
        ?.fonte.url,
    ).toBeNull();
  });
  it('da decidere, gruppi e stato di invio', () => {
    const d = daDecidere(arrivi, ricevute);
    expect(d.map((a) => a.id)).toEqual(esempio.attesi.daDecidere);
    expect(raggruppa(d).map((g) => g.arrivi.map((a) => a.id))).toEqual(esempio.attesi.gruppi);
    // La stessa parola con il pinyin scritto con o senza spazi è un solo gruppo.
    expect(raggruppa(arrivi.slice(0, 2))).toHaveLength(1);
    const m = ultimeRicevute(ricevute);
    expect(Object.fromEntries(arrivi.map((a) => [a.id, statoInvio(a.id, m)]))).toEqual(
      esempio.attesi.invio,
    );
  });
  it('indirizzi tra le due app', () => {
    expect(linkParola('火锅', '/hanzi-studio/archivio/lemma/lemma-1')).toBe(
      esempio.attesi.linkParola,
    );
    expect(linkContenuto('v-abcdefghijk', { ms: 6000, riga: 1 })).toBe(
      esempio.attesi.linkContenuto,
    );
    expect(linkLemma('lemma-1')).toBe(esempio.attesi.linkLemma);
    expect(linkInArrivo()).toBe(esempio.attesi.linkInArrivo);
  });
  it('si torna solo dentro le due app', () => {
    expect(ritornoValido('/hanzi-studio/statistiche?x=1')).toBe('/hanzi-studio/statistiche?x=1');
    for (const x of [
      'https://male.example/hanzi-studio/',
      '//male.example',
      '/altro/',
      'javascript:alert(1)',
      '/hanzi-studio/../altro',
      '',
      null,
    ])
      expect(ritornoValido(x)).toBeNull();
  });
});

describe('deposito del ponte', () => {
  let p: Ponte;
  afterEach(async () => {
    p.chiudi();
    await p.db.delete();
  });
  it('invia senza doppioni, Studio risponde, Interactive vede l’esito', async () => {
    p = new Ponte('prova-ponte');
    const { tipo, zh, pinyin, glossaEn, significatoIt, frase, frasePinyin, fraseIt, fonte } =
      arrivi[0];
    const dati = { tipo, zh, pinyin, glossaEn, significatoIt, frase, frasePinyin, fraseIt, fonte };
    expect((await p.invia(dati)).nuovo).toBe(true);
    const bis = await p.invia(dati);
    expect(bis.nuovo).toBe(false);
    expect(await p.inAttesa()).toHaveLength(1);
    await p.rispondi([bis.arrivo.id], 'accettato', 'lemma-1');
    expect(await p.inAttesa()).toHaveLength(0);
    expect(statoInvio(bis.arrivo.id, ultimeRicevute(await p.db.ricevute.toArray()))).toBe(
      'accettata',
    );
    await p.rispondi([bis.arrivo.id], 'ripristinato', null);
    // L'arrivo originale non cambia mai.
    expect(await p.db.arrivi.get(bis.arrivo.id)).toEqual(bis.arrivo);
  });
  it('la fotografia dei lemmi si aggiorna solo se cambia', async () => {
    p = new Ponte('prova-ponte');
    const s = esempio.stati as StatoLemma[];
    expect(await p.scriviStati(s)).toBe(true);
    expect(await p.scriviStati(s)).toBe(false);
    expect(await p.scriviStati([])).toBe(true);
    expect(await p.db.stati.count()).toBe(0);
  });
});
