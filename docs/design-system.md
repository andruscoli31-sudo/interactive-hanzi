# Design System 1.0 – Interactive Hanzi

Fonte di verità per il design. Implementazione: `src/styles/tokens.css` (token),
`src/styles/components.css` (componenti), `src/styles/fonts.css` (font locali, generato).
Pagina di prova con tutti i componenti nei due temi: `design/index.html`
(in locale: servire la cartella del progetto con un server statico). Pubblicata su GitHub Pages in `/styleguide/`
con `<meta name="robots" content="noindex, nofollow">`.

**Principi.** Editorialità · centralità del contenuto · supporto contestuale · continuità con Hanzi SRS.
Vietati: gradienti estesi, glow persistenti, superfici cromaticamente competitive.

## 1. Palette

| Token                                      | Scuro                             | Chiaro                            | Uso                                               |
| ------------------------------------------ | --------------------------------- | --------------------------------- | ------------------------------------------------- |
| `--bg-base`                                | `#09090B` Void Black              | `#F1F1F3`                         | sfondo                                            |
| `--bg-surface`                             | `#111114`                         | `#F8F8FA`                         | pannelli                                          |
| `--bg-elevated`                            | `#19191E`                         | `#FFFFFF`                         | card                                              |
| `--bg-hover` / `--bg-active`               | `#212127` / `#2A2A31`             | `#E8E8EC` / `#DCDCE2`             | stati interattivi                                 |
| `--color-accent`                           | `#C6FF00` Acid Lime               | `#C6FF00`                         | **riempimenti**: pulsante primario, filtro attivo |
| `--color-on-accent`                        | `#09090B`                         | `#09090B`                         | testo su lime                                     |
| `--color-accent-ink`                       | `#C6FF00`                         | `#4A6000`                         | accento come testo, bordo o indicatore            |
| `--text-primary` / `-secondary` / `-muted` | `#F4F4F5` / `#A1A1AA` / `#71717A` | `#09090B` / `#52525B` / `#71717A` | testo                                             |
| `--border-default`                         | `#29292F`                         | `#D4D4D8`                         | separatori decorativi                             |
| `--border-strong`                          | `#71717A`                         | `#71717A`                         | confine dei controlli (≥ 3:1)                     |
| `--color-audio`                            | `#00D9FF`                         | `#006E86`                         | audio e sincronizzazione                          |
| `--color-music`                            | `#FF3DAB`                         | `#B8005A`                         | musica                                            |
| `--color-insight`                          | `#A78BFA`                         | `#6139D1`                         | approfondimento                                   |
| `--color-warning`                          | `#FF9F43`                         | `#8A4A00`                         | avvisi                                            |

Il PDF del Design System riporta `#71717Z` per il testo muted; il valore corretto è `#71717A`.

### Decisioni (approvate il 2026-12-09)

- **Il tema chiaro non era definito** nei documenti ricevuti (solo "stesso sistema di colori invertito"):
  i valori della colonna "Chiaro" sono stati proposti e **approvati**; calcolati per rispettare WCAG 2.2 AA.
- **Il lime non si legge su fondo chiaro** (contrasto ≈ 1,2:1). Nel tema chiaro resta solo come riempimento;
  testo, bordi e indicatori usano `--color-accent-ink` (oliva scuro). I pulsanti lime hanno un bordo `accent-ink`.
- **`--text-muted` (`#71717A`) non raggiunge 4,5:1 sui fondi scuri** (4,12 su Void Black, 3,62 sulle card).
  Resta nei token come da specifica ma è ammesso **solo su elementi disabilitati o decorativi** (esenti da WCAG 1.4.3).
  Timestamp, placeholder e metadati usano `--text-secondary`. Un test impedisce l'uso di muted fuori da selettori `disabled`. Decisione confermata: nessun testo informativo usa questo colore.

## 2. Tipografia

| Famiglia      | Token          | Uso                                                                    |
| ------------- | -------------- | ---------------------------------------------------------------------- |
| Geist         | `--font-ui`    | navigazione, titoli, interfaccia                                       |
| Noto Sans SC  | `--font-hanzi` | cinese semplificato: 21 / 24 / 25 px (`data-reader-size` sm / md / lg) |
| Inter         | `--font-text`  | pinyin, traduzioni, definizioni: 16 px (intervallo 15–17)              |
| IBM Plex Mono | `--font-mono`  | timestamp e metadati tecnici                                           |

I font sono **locali** (`src/fonts`, 4,8 MB, nessun CDN), rigenerabili con `npm run fonts`.
Inter include `latin-ext`, necessario ai toni del pinyin (ǎ ǒ ǔ ǖ…). Noto Sans SC è diviso per
`unicode-range`: il browser scarica solo i blocchi dei caratteri usati.
Le dimensioni sono in `rem`: la dimensione del testo regolabile dall'utente scala tutto.

## 3. Forme e ritmo

- Raggi: `--radius-sm/md/lg/xl` = 5, 9, 13, 18 px.
- Spaziatura (multipli di 4): `--space-1/2/3/4/6/8/12` = 4, 8, 12, 16, 24, 32, 48 px.
- Icone lineari 18 / 20 px (`--icon-sm/md`), tratto 1,75; sprite in `src/design/icons.svg`.
- Area di tocco minima dei controlli: 44 px (`--size-target`); filter pill 36 px (nel Feed 44 px).
- Safe area: `--safe-top` / `--safe-bottom` (= `env(safe-area-inset-*)`, 0 dove non esiste). La barra superiore aggiunge `--safe-top`, la barra
  in basso `--safe-bottom`; ogni elemento `position: fixed` in alto deve usare `--safe-top` (lo verifica `tests/state.test.js`).
- Misure di struttura: `--size-header` 56 px, `--size-nav` 64 px (barra in basso), `--size-rail` 192 px (rail a sinistra da 1100 px),
  `--size-side` 360 px (colonna/cassetto della parola e trascrizione a destra).

## 4. Movimento

| Token            | Durata | Uso                        |
| ---------------- | ------ | -------------------------- |
| `--motion-fast`  | 140 ms | hover e pulsanti           |
| `--motion-small` | 200 ms | piccoli pannelli, conferme |
| `--motion-view`  | 300 ms | cambio vista               |
| `--motion-side`  | 400 ms | pannelli laterali          |

Skeleton scuri (impulso di tonalità, nessun gradiente). **Movimento ridotto:** con
`prefers-reduced-motion: reduce` oppure `data-motion="off"` (impostazione dell'app, PARTE 8) le durate
diventano 0,01 ms e spinner/skeleton non si animano; il caricamento resta visibile (anello statico, blocco pieno).

## 5. Componenti e stati

Classi in `components.css`; `is-hover`, `is-active`, `is-focus` replicano gli stati nella pagina di prova.
Convenzione di markup: `aria-pressed` (pulsanti, pill, controlli), `aria-current` (card), `aria-busy` + `.is-loading`
(caricamento), `disabled` / `aria-disabled` (disattivato).

| Componente       | Classe                 | normal                  | hover                 | selected                                        | active          | disabled    | loading               |
| ---------------- | ---------------------- | ----------------------- | --------------------- | ----------------------------------------------- | --------------- | ----------- | --------------------- |
| Primary button   | `.btn.btn-primary`     | lime                    | lime chiaro           | bordo 2 px + spunta                             | lime scuro      | grigio      | spinner               |
| Secondary button | `.btn.btn-secondary`   | bordo                   | fondo hover           | bordo 2 px accent + spunta                      | fondo active    | testo muted | spinner               |
| Filter pill      | `.pill`                | bordo                   | fondo hover           | **lime pieno + spunta**                         | fondo active    | testo muted | spinner               |
| Content card     | `.card`                | elevated                | bordo forte           | bordo 2 px accent + spunta                      | fondo active    | testo muted | skeleton              |
| Search           | `.search`              | bordo forte             | bordo secondario      | bordo 2 px accent                               | (focus: anello) | muted       | spinner               |
| Player controls  | `.ctrl`, `.ctrl--play` | trasparente             | fondo hover           | colore audio + barra sotto                      | fondo active    | muted       | spinner               |
| Lexical panel    | `.lex-panel`           | surface                 | n/a (non interattivo) | parola salvata: pulsante "In Hanzi" selezionato | n/a             | muted       | skeleton, `aria-busy` |
| Conferma         | `.toast`               | `role="status"`, 200 ms |                       |                                                 |                 |             |                       |

Il lettore (PARTE 4) usa `.player`, `.ctrl`, `.pill`, `.lex-panel` più gli stili in `src/styles/reader.css` (stessa regola: solo token). Vedi `docs/reader.md`.

Scheda della bacheca del Feed (FASE 2): `.feed-card--pin` in `src/styles/feed.css` (solo token). Miniatura con segnaposto per tipologia
(`data-type` → `--color-audio` video, `--color-music` musica, `--color-insight` notizie, `--color-warning` blog, `--bg-active` testo/altro:
provvisorio, palette da decidere con il mockup). Testi su questi fondi: coppie verificate in `contrast-pairs.js`. Lo stato «Salvato» ha anche testo, non solo colore.

Altri elementi: `.empty-state` (icona, titolo, testo: schermata vuota), `.tag` (tipologia: etichetta testuale + colore semantico), `.skeleton`, `.spinner`,
tipografia (`.hanzi`, `.pinyin`, `.gloss`, `.timestamp`, `.title`).

## 6. Accessibilità (WCAG 2.2 AA)

- **Contrasto verificato da script**: `npm run contrast` (tabella) e `tests/design.test.js` (in CI).
  44 coppie primo piano/sfondo per tema (88 in totale), con soglia 4,5:1 (testo) o 3:1 (bordi dei controlli, focus, indicatori),
  su tutti gli sfondi e stati hover/active usati dai componenti. Se si cambia un token, il test si rompe.
- **Lo stato non dipende solo dal colore**: selezionato = spunta e/o bordo spesso; controllo attivo = barra sotto l'icona.
- **Focus visibile** su ogni controllo: anello 2 px con scarto 2 px (`--color-focus`: lime in scuro, nero in chiaro).
- Aree di tocco ≥ 44 px, etichette `aria-label` sulle icone, `role="status"` per le conferme,
  `lang="zh-Hans"` sul cinese, dimensione del testo scalabile.
- **Non verificato ancora**: lettori di schermo reali e dispositivi (PARTE 13); il contrasto di testi sopra immagini/video.

## 7. Regole di uso dei token

`components.css`, `app.css` e `reader.css` non contengono colori, px o ms scritti a mano: solo `var(--*)`. Un test lo impedisce.
Nuovi valori vanno aggiunti prima in `tokens.css` e in questo documento.
