// Bozze verso Hanzi (FASE 5). Una bozza di parola resta in Interactive Hanzi (Raccolte › Bozze) con la sua data di creazione;
// «Invia a Hanzi» la compila e la rende visibile a Hanzi SRS tramite lo schema condiviso, senza entità nuove:
//   • i campi in preparazione stanno nella bozza (`drafts.extra.fields`): it, ex, tags, cat, enProv (inglese provvisorio, da CC-CEDICT);
//   • all'invio passano in `lexical_items.extra.hanzi` (campi senza colonna, docs/schema.md §5) riempiendo SOLO i vuoti;
//   • `drafts.extra.sent_at` ricorda l'invio. `created_at` non cambia mai. Si sincronizza con il motore esistente (docs/sync.md).
// La traduzione in italiano non viene dal dizionario: la porta l'utente copiando/incollando da un'IA esterna (nessun dato lascia l'app).
// Logica senza DOM: tests/send-hanzi.test.js.
import { listDrafts } from './drafts.js';

export const FIELD_KEYS = ['it', 'ex', 'tags', 'cat'];
const MAX_DEFS = 3;

const isEmpty = (v) => v == null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === '');
const live = (d) => !d.deleted_at;

/**
 * Stato di una bozza di parola rispetto a Hanzi:
 *  - 'not_sent'  → non inviata;
 *  - 'to_sync'   → inviata (`sent_at`), ma bozza o parola non sono ancora nel database condiviso: Hanzi non la vede;
 *  - 'synced'    → bozza e parola sono nel database (il motore le ha scritte con la versione attuale).
 * @param isSynced (tabella, riga) → true se il motore ha già inviato quella versione
 */
export function draftStatus(repo, d, isSynced) {
  if (!sentAt(d)) return 'not_sent';
  const item = itemOf(repo, d);
  return isSynced('drafts', d) && (!item || isSynced('lexical_items', item)) ? 'synced' : 'to_sync';
}

export const wordDrafts = (repo) => listDrafts(repo).filter((d) => d.kind === 'word');
const itemOf = (repo, d) =>
  repo.data.lexical_items.find((i) => i.id === d.lexical_item_id && live(i)) ?? null;

/** Campi in preparazione di una bozza ({} se nessuno). */
export const fieldsOf = (d) => d.extra?.fields ?? {};
export const sentAt = (d) => d.extra?.sent_at ?? null;

const touch = (row, now) => {
  row.updated_at = now;
  row.version += 1;
};

/** Riconoscimento automatico: carattere, pinyin con toni, inglese provvisorio (CC-CEDICT) e frase d'esempio dal contesto salvato. */
export function recognize(repo, draft, dict = null) {
  const item = itemOf(repo, draft);
  if (!item) return null;
  const entries = dict?.get?.(item.characters) ?? [];
  const entry = entries.find((e) => e.key === item.pinyin_key) ?? entries[0] ?? null;
  const enProv = entry ? entry.defs.slice(0, MAX_DEFS).join('; ') : '';
  const occ =
    repo.data.occurrences.find((o) => !o.deleted_at && o.id === draft.occurrence_id) ??
    repo.data.occurrences
      .filter((o) => !o.deleted_at && o.lexical_item_id === item.id && o.sentence)
      .sort((a, b) => b.created_at - a.created_at)[0] ??
    null;
  return {
    characters: item.characters,
    pinyin: item.pinyin,
    enProv,
    ex: occ?.sentence ?? '',
  };
}

/** Compila i campi vuoti della bozza con ciò che si riconosce da solo (non tocca quelli già compilati). */
export function prepareDraft(repo, draft, dict = null, now = Date.now()) {
  const rec = recognize(repo, draft, dict);
  if (!rec) return null;
  const fields = { ...fieldsOf(draft) };
  let changed = false;
  for (const k of ['ex', 'enProv']) {
    if (isEmpty(fields[k]) && !isEmpty(rec[k])) {
      fields[k] = rec[k];
      changed = true;
    }
  }
  if (changed) {
    draft.extra = { ...(draft.extra ?? {}), fields };
    touch(draft, now);
  }
  return { ...rec, ...fields };
}

/** Modifica a mano un campo della bozza (testo, o tag separati da virgola). */
export function setField(repo, id, key, value, now = Date.now()) {
  const d = repo.data.drafts.find((x) => live(x) && x.id === id && x.kind === 'word');
  if (!d || ![...FIELD_KEYS, 'enProv'].includes(key)) return null;
  const v = key === 'tags' ? parseTags(value) : String(value ?? '').trim();
  d.extra = { ...(d.extra ?? {}), fields: { ...fieldsOf(d), [key]: v } };
  touch(d, now);
  repo.commit();
  return d;
}

export const parseTags = (s) =>
  Array.isArray(s)
    ? s
        .map(String)
        .map((t) => t.trim())
        .filter(Boolean)
    : String(s ?? '')
        .split(/[,，、;；]/)
        .map((t) => t.trim())
        .filter(Boolean);

// ───────── «Copia per IA» ─────────

/** Testo da incollare in un'IA: parole con ciò che si sa, e il formato fisso della risposta. */
export function buildAiPrompt(repo, drafts, dict = null) {
  const blocks = [];
  for (const d of drafts) {
    const rec = recognize(repo, d, dict);
    if (!rec) continue;
    const f = fieldsOf(d);
    const en = f.enProv || rec.enProv;
    const ex = f.ex || rec.ex;
    blocks.push(
      [
        `### ${rec.characters}`,
        `pinyin: ${rec.pinyin}`,
        ...(en ? [`significato provvisorio (inglese): ${en}`] : []),
        ...(ex ? [`esempio dato: ${ex}`] : []),
      ].join('\n'),
    );
  }
  return [
    'Sei un insegnante di cinese per uno studente italiano di livello A1–A2.',
    'Per ogni parola qui sotto compila i campi. Rispondi SOLO con i blocchi nel formato indicato, uno per parola, senza altro testo.',
    "- italiano: traduzione in italiano, breve (obbligatoria)\n- esempio: una frase d'esempio in cinese semplice (usa quella data se va bene)\n- tag: parole chiave in italiano separate da virgola\n- categoria: una sola categoria (per esempio: cibo, viaggi, lavoro)",
    '',
    'PAROLE:',
    blocks.join('\n\n'),
    '',
    'FORMATO DA RESTITUIRE (ripeti per ogni parola, con lo stesso carattere nell’intestazione):',
    '### <carattere>',
    'pinyin: <pinyin con toni>',
    'italiano: <traduzione in italiano>',
    'esempio: <frase d’esempio in cinese>',
    'tag: <tag separati da virgola>',
    'categoria: <una categoria>',
  ].join('\n');
}

// ───────── «Incolla risposta» ─────────

const KEYS = {
  pinyin: 'pinyin',
  italiano: 'it',
  traduzione: 'it',
  esempio: 'ex',
  tag: 'tags',
  tags: 'tags',
  categoria: 'cat',
};

/** Legge i blocchi `### <carattere>` + righe `chiave: valore`. Chiavi sconosciute ignorate; code fence tollerate. */
export function parseAiAnswer(text) {
  const entries = [];
  let cur = null;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw
      .replace(/^[\s>*-]*/, '')
      .replace(/\*\*/g, '')
      .trim();
    if (!line || line.startsWith('```')) continue;
    const head = /^#{1,6}\s*(.+)$/.exec(line);
    if (head) {
      cur = { characters: head[1].trim(), fields: {} };
      entries.push(cur);
      continue;
    }
    const kv = /^([A-Za-zÀ-ÿ]+)\s*[:：]\s*(.*)$/.exec(line);
    if (kv && cur) {
      const key = KEYS[kv[1].toLowerCase()];
      if (key) cur.fields[key] = key === 'tags' ? parseTags(kv[2]) : kv[2].trim();
    }
  }
  return entries;
}

const norm = (py) =>
  String(py ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s\d]/g, '')
    .toLowerCase();

/**
 * Abbina ogni voce a una bozza di parola dell'insieme `drafts` (stesso carattere; se ci sono omografi, anche il pinyin).
 * Atomico: se qualcosa non torna non si modifica nulla.
 * @returns {{ok:true, applied:number} | {ok:false, error:string}}
 */
export function applyAnswer(repo, drafts, text, now = Date.now()) {
  const entries = parseAiAnswer(text);
  if (!entries.length) {
    return {
      ok: false,
      error: 'Non trovo nessuna voce: ogni parola deve iniziare con «### carattere».',
    };
  }
  const pool = drafts.filter((d) => d.kind === 'word' && itemOf(repo, d));
  const plan = new Map();
  for (const e of entries) {
    let cands = pool.filter((d) => itemOf(repo, d).characters === e.characters);
    if (!cands.length) {
      return {
        ok: false,
        error: `Voce non riconosciuta: «${e.characters}» non è tra le parole scelte. Non ho salvato nulla.`,
      };
    }
    if (cands.length > 1 && e.fields.pinyin) {
      const byPy = cands.filter((d) => norm(itemOf(repo, d).pinyin) === norm(e.fields.pinyin));
      if (byPy.length) cands = byPy;
    }
    if (cands.length > 1) {
      return {
        ok: false,
        error: `«${e.characters}» ha più letture tra le parole scelte: scrivi anche la riga «pinyin:». Non ho salvato nulla.`,
      };
    }
    if (isEmpty(e.fields.it)) {
      return {
        ok: false,
        error: `Manca la traduzione in italiano per «${e.characters}». Non ho salvato nulla.`,
      };
    }
    if (plan.has(cands[0].id)) {
      return {
        ok: false,
        error: `«${e.characters}» compare due volte nella risposta. Non ho salvato nulla.`,
      };
    }
    plan.set(cands[0].id, e.fields);
  }
  const missing = pool.filter((d) => !plan.has(d.id));
  if (missing.length) {
    const names = missing.map((d) => `«${itemOf(repo, d).characters}»`).join(', ');
    return { ok: false, error: `Nella risposta mancano: ${names}. Non ho salvato nulla.` };
  }
  for (const d of pool) {
    const f = plan.get(d.id);
    const fields = { ...fieldsOf(d) };
    for (const k of FIELD_KEYS) if (!isEmpty(f[k])) fields[k] = f[k];
    d.extra = { ...(d.extra ?? {}), fields };
    touch(d, now);
    if (sentAt(d)) mergeIntoItem(repo, d, now); // già inviata: i campi nuovi raggiungono Hanzi (solo dove è vuoto)
  }
  repo.commit();
  return { ok: true, applied: plan.size };
}

// ───────── «Invia a Hanzi» ─────────

/** Porta i campi della bozza in `lexical_items.extra.hanzi`, riempiendo solo i campi vuoti. @returns true se qualcosa è cambiato */
function mergeIntoItem(repo, d, now) {
  const item = itemOf(repo, d);
  if (!item) return false;
  const f = fieldsOf(d);
  const hz = { ...(item.extra?.hanzi ?? {}) };
  let changed = false;
  const put = (key, value) => {
    if (isEmpty(hz[key]) && !isEmpty(value)) {
      hz[key] = value;
      changed = true;
    }
  };
  put('py', item.pinyin);
  put('it', f.it);
  put('ex', f.ex);
  put('tags', f.tags);
  put('cat', f.cat);
  put('enProv', f.enProv); // inglese provvisorio: non sostituisce l'italiano
  if (changed) {
    item.extra = { ...(item.extra ?? {}), hanzi: hz };
    touch(item, now);
  }
  return changed;
}

/**
 * Invia le bozze di parola indicate. Idempotente: la data di invio e quelle di creazione non cambiano, i campi già compilati in Hanzi
 * non si sovrascrivono. Le bozze che non sono parole (frasi, note) restano dove sono.
 * @returns {{sent:number, already:number, skipped:number}}
 */
export function sendDrafts(repo, ids, dict = null, now = Date.now()) {
  const sum = { sent: 0, already: 0, skipped: 0 };
  for (const id of ids) {
    const d = repo.data.drafts.find((x) => live(x) && x.id === id);
    if (!d || d.kind !== 'word' || !itemOf(repo, d)) {
      sum.skipped += 1;
      continue;
    }
    prepareDraft(repo, d, dict, now);
    mergeIntoItem(repo, d, now);
    if (sentAt(d)) {
      sum.already += 1;
      continue;
    }
    d.extra = { ...(d.extra ?? {}), sent_at: now };
    touch(d, now);
    sum.sent += 1;
  }
  repo.commit();
  return sum;
}
