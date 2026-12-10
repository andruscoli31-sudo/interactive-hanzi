// Consigli semplici e spiegabili (PARTE 9): nessun modello di apprendimento automatico, nessuna profilazione esterna.
// Il punteggio di un elemento del feed è la SOMMA di quattro contributi, ciascuno con il suo motivo in italiano:
//   1. parole che stai studiando che compaiono nel titolo/estratto  (+3 ciascuna, al massimo 5 parole)
//   2. interessi scelti nelle Impostazioni                          (+4 per interesse, al massimo 2)
//   3. tipologie scelte nelle Impostazioni (solo se le hai ristrette) (+2)
//   4. fonti/siti da cui hai già salvato contenuti                  (+2, +3 da 3 salvataggi in su)
// Tutto lavora sui dati del dispositivo. Test: tests/recommend.test.js.
import { TYPE_LABELS } from '../feed/store.js';

export const WEIGHTS = Object.freeze({
  word: 3,
  maxWords: 5,
  interest: 4,
  maxInterests: 2,
  type: 2,
  source: 2,
  sourceOften: 3,
  sourceOftenFrom: 3,
});

/** Parole chiave (cinese semplificato + il nome italiano) per ogni interesse. */
export const INTEREST_KEYWORDS = Object.freeze({
  cultura: ['文化', '传统', '节日', '艺术', '电影', '文学', '春节', '京剧', 'cultura'],
  geografia: ['地理', '山脉', '河流', '城市', '省份', '岛屿', '气候', '地区', 'geografia'],
  attualità: ['新闻', '最新', '记者', '报道', '社会', '经济', '事件', 'attualità'],
  geopolitica: [
    '外交',
    '政府',
    '总统',
    '制裁',
    '战争',
    '联盟',
    '主权',
    '谈判',
    '军事',
    'geopolitica',
  ],
  storia: ['历史', '古代', '朝代', '帝国', '革命', '世纪', '考古', 'storia'],
  tecnologia: ['科技', '技术', '人工智能', '互联网', '软件', '芯片', '机器人', 'tecnologia'],
  cucina: ['美食', '烹饪', '食谱', '菜谱', '餐厅', '面条', '饺子', '做饭', 'cucina'],
  musica: ['音乐', '歌曲', '歌手', '演唱会', '乐队', '专辑', '钢琴', 'musica'],
});

export const host = (url) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
};

/**
 * Contesto dai dati del dispositivo.
 * @param repo archivio della libreria · @param settings impostazioni normalizzate
 */
export function buildContext(repo, settings) {
  const live = (r) => !r.deleted_at;
  const d = repo.data;
  // «Parole che stai studiando»: tutte le voci lessicali (salvate qui o arrivate da Hanzi SRS), esclusi i singoli caratteri
  // (troppo frequenti per dire qualcosa: 我, 的, 好…).
  const words = [
    ...new Set(
      d.lexical_items
        .filter(live)
        .map((i) => i.characters)
        .filter((c) => [...c].length >= 2),
    ),
  ];
  // Siti da cui hai salvato spesso: contenuti salvati (parole o frasi) o messi in una raccolta.
  const savedContentIds = new Set([
    ...d.saves.filter(live).map((s) => s.content_id),
    ...d.collection_contents.map((r) => r.content_id),
  ]);
  const hosts = new Map();
  for (const c of d.contents.filter(live)) {
    if (!savedContentIds.has(c.id)) continue;
    const h = host(c.url);
    if (h) hosts.set(h, (hosts.get(h) ?? 0) + 1);
  }
  const types = settings.content.types;
  return {
    words,
    interests: settings.content.interests,
    types,
    typesNarrowed: types.length < Object.keys(TYPE_LABELS).length,
    hosts,
  };
}

const plural = (n, one, many) => (n === 1 ? one : many);

/** Punteggio e motivi di un elemento. @returns {{score:number, reasons:{kind,points,text}[]}} */
export function scoreItem(item, ctx) {
  const text = `${item.title ?? ''} ${item.excerpt ?? ''}`;
  const reasons = [];

  const found = ctx.words.filter((w) => text.includes(w));
  if (found.length) {
    const n = Math.min(found.length, WEIGHTS.maxWords);
    const shown = found.slice(0, 3).join(', ') + (found.length > 3 ? '…' : '');
    reasons.push({
      kind: 'words',
      points: n * WEIGHTS.word,
      text: `contiene ${found.length} ${plural(found.length, 'parola che stai studiando', 'parole che stai studiando')}: ${shown}`,
    });
  }

  const lower = text.toLowerCase();
  const hit = ctx.interests.filter((i) =>
    (INTEREST_KEYWORDS[i] ?? []).some((k) => lower.includes(k)),
  );
  for (const i of hit.slice(0, WEIGHTS.maxInterests)) {
    reasons.push({
      kind: 'interest',
      points: WEIGHTS.interest,
      text: `parla di «${i}», uno dei tuoi interessi`,
    });
  }

  if (ctx.typesNarrowed && ctx.types.includes(item.type)) {
    reasons.push({
      kind: 'type',
      points: WEIGHTS.type,
      text: `è della tipologia che hai scelto: ${TYPE_LABELS[item.type] ?? item.type}`,
    });
  }

  const h = host(item.url);
  const saved = h ? (ctx.hosts.get(h) ?? 0) : 0;
  if (saved > 0) {
    reasons.push({
      kind: 'source',
      points: saved >= WEIGHTS.sourceOftenFrom ? WEIGHTS.sourceOften : WEIGHTS.source,
      text: `viene da ${h}, da cui hai già salvato ${saved} ${plural(saved, 'contenuto', 'contenuti')}`,
    });
  }

  return { score: reasons.reduce((s, r) => s + r.points, 0), reasons };
}

/**
 * Elementi consigliati, dal punteggio più alto; a parità, i più recenti. Gli elementi senza alcun motivo non compaiono.
 * @returns {{item, score, reasons}[]}
 */
export function recommend(items, ctx, { limit = 5 } = {}) {
  const when = (i) => Date.parse(i.published_at ?? '') || i.added_at || 0;
  return items
    .map((item) => ({ item, ...scoreItem(item, ctx) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || when(b.item) - when(a.item))
    .slice(0, limit);
}

/** Spiegazione del calcolo, mostrata nell'interfaccia (stessi pesi del codice). */
export const EXPLANATION = [
  `Parole che stai studiando nel titolo o nell’estratto: +${WEIGHTS.word} ciascuna (fino a ${WEIGHTS.maxWords}). Contano le parole di almeno due caratteri nel tuo vocabolario.`,
  `Interessi scelti nelle Impostazioni: +${WEIGHTS.interest} per interesse (fino a ${WEIGHTS.maxInterests}), se compare una sua parola chiave.`,
  `Tipologia scelta nelle Impostazioni: +${WEIGHTS.type}, solo se hai ristretto le tipologie.`,
  `Siti da cui hai già salvato contenuti o raccolte: +${WEIGHTS.source}, oppure +${WEIGHTS.sourceOften} da ${WEIGHTS.sourceOftenFrom} salvataggi.`,
  'Il punteggio è la somma; gli elementi senza alcun motivo non compaiono. Nessun modello di apprendimento automatico, nessun dato lascia il dispositivo.',
];
