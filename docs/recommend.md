# Consigli «Per te» (PARTE 9)

Sezione in cima al Feed con i 5 elementi dal punteggio più alto. Ogni consiglio mostra **perché** (con i punti di ogni motivo)
e il riquadro «Come si calcola il punteggio» spiega la formula. Nessun modello di apprendimento automatico, nessuna profilazione
esterna: tutto si calcola sul dispositivo (`src/recommend/score.js`, test in `tests/recommend.test.js`).

| Contributo                | Punti                          | Dati usati                                                          |
| ------------------------- | ------------------------------ | ------------------------------------------------------------------- |
| Parole che stai studiando | +3 ciascuna, fino a 5 parole   | voci lessicali (salvate qui o arrivate da Hanzi SRS), ≥ 2 caratteri |
| Interessi                 | +4 per interesse, fino a 2     | Impostazioni › Contenuti, con parole chiave in cinese e italiano    |
| Tipologie scelte          | +2                             | solo se le tipologie sono state ristrette                           |
| Siti già salvati          | +2 (oppure +3 da 3 salvataggi) | host dei contenuti salvati o messi in raccolta                      |

Gli elementi senza alcun motivo non compaiono; a parità di punteggio vince il più recente.

## Limiti

- Le parole chiave degli interessi sono un elenco breve e fisso (`INTEREST_KEYWORDS`): non capisce sinonimi.
- Le parole di un solo carattere non contano (troppo frequenti).
- La corrispondenza è per sottostringa sul titolo e sull'estratto, senza segmentazione.
- «Raccolte salvate spesso» è letto come «siti da cui hai salvato contenuti o raccolte».
