# Segmentazione e dizionario (PARTE 5)

Tocco su una parola → pannello con parola, letture, significato, frase, esempi e fonte. Corrisponde alla «PARTE 6» del
brief originale (l'addendum ha rinumerato le parti).

## Componenti

| Cosa              | Come                                                                                                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Segmentazione     | **jieba** (`jieba-wasm` 2.4.0, MIT, binding WebAssembly di jieba-rs), copiato in `src/vendor/jieba-wasm`. Si carica solo quando si apre un contenuto (~4 MB).                    |
| Dizionario        | **CC-CEDICT**, dump del 13/12/2025 (pacchetto `cedict-json`), elaborato da `scripts/build-dict.mjs` in `src/dict/cedict.tsv` (121 824 voci, 8 MB, ~3,4 MB compressi sul server). |
| Letture nel testo | `pinyin-pro` (contesto della frase) corretto dal dizionario, vedi sotto.                                                                                                         |
| Ripiego           | Se jieba o il dizionario non si caricano: `Intl.Segmenter` / solo pinyin-pro; il lettore lo dichiara e continua.                                                                 |

Rigenerare: `npm run vendor` (copia le librerie) e `npm run dict` (ricostruisce il TSV).

## Indici (`src/dict/dictionary.js`)

`get(parola|carattere)` → tutte le letture · `charReadings(c)` → letture distinte di un carattere ·
`byPinyin('yin2hang2')` e `byPinyinToneless('yinhang')` → voci per pinyin · `containing(testo)` → parole composte (esempi).
Formato di una riga: `semplificato ⇥ pinyin numerico ⇥ significato ⇥ significato …` (ü = `v`, tono neutro = `5`).
I rimandi di CC-CEDICT (`CL:家[jia1]`, `道行[dao4 heng2]`) vengono resi leggibili («Classificatore: 家 (jiā)»).

## Polifonia

1. `annotate()` parte dalla lettura di pinyin-pro (toni di dizionario: nessun sandhi, 不 resta _bù_, 一 resta _yī_, così le chiavi coincidono con CC-CEDICT).
2. Per ogni carattere con più letture nel dizionario, le parole di CC-CEDICT di 2–4 caratteri che lo contengono «votano» la
   lettura (peso = lunghezza, +1 se la parola coincide con un pezzo di jieba). Le parole ambigue non votano.
   Vince la lettura più votata (quella di pinyin-pro vale 1).
3. Il pannello mostra **tutte** le letture del dizionario; quella del contesto è la prima, con «nel contesto». Si può
   scegliere un'altra lettura: cambiano pinyin e significato e si salva quella (chiave `pinyin_key` diversa).

Test (`tests/polyphony.test.js`, `tests/readings.test.js`, e2e): 银行 _háng_ · 内行/行业 _háng_ · 不行 _xíng_ · 头发很长 _cháng_ ·
他长大了/校长 _zhǎng_ · 还是/还没 _hái_ · 还书/还款 _huán_.

**Limite noto:** il contesto vale solo quando una parola di CC-CEDICT lo dice. «还钱» non è in CC-CEDICT, quindi resta la
lettura di pinyin-pro (_hái_, sbagliata): nel pannello _huán_ è comunque tra le letture e si può scegliere.

## Significati in inglese

CC-CEDICT è cinese-inglese: i significati sono in **inglese** (etichetta «Significato (inglese)»). Nel database
`lexical_items.meaning` salva quelle definizioni (le prime tre). Una traduzione italiana non c'è ancora.

## Licenza e citazione

CC-CEDICT è **CC BY-SA 4.0**. Il pannello Approfondimento mostra sempre «Dizionario: CC-CEDICT, licenza CC BY-SA 4.0»
con i collegamenti. `src/dict/LICENSE.md` descrive le modifiche; il file derivato `cedict.tsv` resta CC BY-SA 4.0.
Il codice dell'app non è coperto da quella licenza.

## Limiti

- Prima apertura: ~7 MB da scaricare (3,4 + ~1,5 compressi); la cache offline è nella PARTE 11.
- jieba non conosce tutte le parole: i pezzi sconosciuti si dividono in parole di CC-CEDICT (massima lunghezza da sinistra).
- Nomi propri, neologismi e nomi di persona possono risultare spezzati o senza significato.
