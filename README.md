# Interactive Hanzi

La casa del tè del cinese vero: video con trascrizione, musica, notizie, podcast, storie e poesia, con ogni parola a portata di dito. Le parole incontrate passano a [Hanzi Studio](https://andruscoli31-sudo.github.io/hanzi-studio/), che le trasforma in studio.

App: https://andruscoli31-sudo.github.io/interactive-hanzi/

## Sviluppo

```bash
npm ci
npm run catalogo     # contenuti delle fonti (serve la rete)
npm run dev
npm run verifica     # stile, tipi, prove di unità, funzioni del server
npm run build && npm run test:e2e
```

## Documenti

- [STATO.md](STATO.md): a che punto siamo
- [DECISIONI.md](DECISIONI.md): scelte e motivi
- [DA_FARE_ANDREA.md](DA_FARE_ANDREA.md): passi che può fare solo il titolare
- [docs/ponte.md](docs/ponte.md): contratto con Hanzi Studio
- [docs/fonti.md](docs/fonti.md): fonti e licenze
- [docs/ripristino.md](docs/ripristino.md): tornare alla prima versione

I significati in inglese vengono da CC-CEDICT, licenza CC BY-SA 4.0.
