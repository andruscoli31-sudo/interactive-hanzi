// Tappa 1 del contratto con Hanzi SRS (docs/schema.md §5): copia vocabolario e bozze di Hanzi nell'archivio
// condiviso. Solo lettura su Hanzi (user_data.payload); lo stato di ripasso (D.srs) resta lì, legato da legacy_card_id.
// Idempotente: rilanciarlo non crea doppioni (chiavi legacy_* e, in mancanza, caratteri + lettura).
import { pinyinKey } from '../lexicon/pinyin.js';
import { stamp } from '../library/repo.js';

const VOWEL = 'aeiouüvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ';
const SYL = new RegExp(
  `(?:zh|ch|sh|[bpmfdtnlgkhjqxzcsrwy])?[${VOWEL}]+(?:ng|n|r)?(?![${VOWEL}])`,
  'gi',
);

/** "yín háng" / "yínháng" / "yin2hang2" → ['yín','háng'] */
export function splitPinyin(py) {
  const out = [];
  for (const tok of String(py ?? '')
    .trim()
    .split(/[\s'’·]+/)
    .filter(Boolean)) {
    const parts = tok.match(/[a-zü]+[1-5]?|[^a-zü\d]+/gi) ? tok.match(SYL) : null;
    out.push(...(parts && parts.join('') === tok ? parts : [tok]));
  }
  return out;
}

const ms = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

/**
 * @param D payload di Hanzi ({cards, dict, del})
 * @returns {{words:number, drafts:number, linked:number, skipped:number}}
 */
export function importHanzi(repo, D, now = Date.now()) {
  const sum = { words: 0, drafts: 0, linked: 0, skipped: 0 };
  const d = repo.data;
  const dead = new Set(Object.keys(D?.del ?? {}));
  const items = d.lexical_items;
  const withMark = (row, t) => {
    const at = ms(t) ?? now;
    row.created_at = row.created_at ?? at;
    return row;
  };
  const upsertWord = (src, legacyKey, legacyId, extra) => {
    const syllables = splitPinyin(src.py);
    if (!src.zh || !syllables.length) return false;
    const key = pinyinKey(syllables);
    let item =
      items.find((i) => !i.deleted_at && i[legacyKey] === String(legacyId)) ??
      items.find((i) => !i.deleted_at && i.characters === src.zh && i.pinyin_key === key);
    const isNew = !item;
    if (isNew) {
      item = {
        ...stamp(now),
        characters: src.zh,
        pinyin: syllables.join(''),
        pinyin_key: key,
        meaning: src.it || null,
        notes: null,
        extra: {},
      };
      items.push(item);
      sum.words += 1;
    } else {
      sum.linked += 1;
    }
    const before = JSON.stringify([item[legacyKey], item.extra, item.meaning]);
    item[legacyKey] = String(legacyId);
    if (!item.meaning && src.it) item.meaning = src.it;
    item.extra = { ...(item.extra ?? {}), hanzi: { ...(item.extra?.hanzi ?? {}), ...extra.hanzi } };
    if (isNew || before !== JSON.stringify([item[legacyKey], item.extra, item.meaning])) {
      item.updated_at = Math.max(item.updated_at ?? 0, ms(src.u) ?? 0, isNew ? now : now);
      if (!isNew) item.version += 1;
    }
    withMark(item, src.added ?? src.ts);
    return true;
  };
  const pick = (o, keys) =>
    Object.fromEntries(keys.filter((k) => o[k] != null && o[k] !== '').map((k) => [k, o[k]]));

  for (const c of D?.cards ?? []) {
    if (!c?.id || dead.has(c.id) || c.deleted) continue;
    const ok = upsertWord(c, 'legacy_card_id', c.id, {
      hanzi: pick(c, ['cats', 'tags', 'ex', 'exPy', 'exIt', 'img', 'dictId']),
    });
    if (!ok) sum.skipped += 1;
  }
  for (const e of D?.dict ?? []) {
    if (!e?.id || dead.has(e.id) || e.deleted) continue;
    if (e.py && e.it) {
      const ok = upsertWord(e, 'legacy_dict_id', e.id, {
        hanzi: pick(e, ['pos', 'tags', 'ex', 'cat']),
      });
      if (!ok) sum.skipped += 1;
    } else if (e.zh) {
      // Bozza: voce senza lettura o significato
      if (d.drafts.some((x) => x.legacy_id === String(e.id) && !x.deleted_at)) continue;
      d.drafts.push({
        ...stamp(now),
        kind: 'note',
        lexical_item_id: null,
        occurrence_id: null,
        content_id: null,
        text: e.zh,
        position: d.drafts.length,
        legacy_id: String(e.id),
        extra: { hanzi: pick(e, ['py', 'pos', 'it', 'tags', 'ex', 'cat']) },
      });
      sum.drafts += 1;
    } else sum.skipped += 1;
  }
  repo.commit();
  return sum;
}

/** Legge il payload di Hanzi dal database (solo SELECT, con il token dell'utente; RLS: solo la sua riga). */
export async function fetchHanziPayload({ baseUrl, anonKey, getToken, userId, fetchFn }) {
  const base = String(baseUrl).replace(/\/+$/, '');
  const res = await fetchFn(
    `${base}/rest/v1/user_data?select=payload&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
    { headers: { apikey: anonKey, Authorization: `Bearer ${await getToken()}` } },
  );
  if (!res.ok) throw new Error(`Lettura dei dati di Hanzi non riuscita (${res.status}).`);
  const rows = await res.json();
  return rows?.[0]?.payload ?? null;
}
