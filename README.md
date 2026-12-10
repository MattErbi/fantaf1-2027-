# FantaF1 2027

Strumento personale di Imperium F1 Team per seguire tutta la lega FantaF1 2027: dashboard, formazione con ottimizzatore, pitwall con live timing, classifica, squadre, mercato valori, utilizzi, motori, sviluppi, finanze. Accesso con password (`SITE_PASSWORD`).

## Come funziona
- `server.js`: server Node senza dipendenze. Serve il sito e fa da ponte verso [OpenF1](https://openf1.org) con cache e richieste a bassa frequenza.
- `lib/league.js`: punteggi (qualifica, gara, sorpassi, scuderie), moltiplicatori (sviluppo + degrado PU), utilizzi e contratti, valori in crediti, Mondiale.
- `lib/f1.js`: dati F1, tracciato, posizioni delle auto, stima di strategia (soste), passo gara e degrado gomme.
- `data/league.json`: squadre, calendario, piloti, valori, formazioni, sviluppi, albo.
- `public/`: il sito (HTML, CSS, JS senza librerie).

## Variabili d'ambiente (su Render)
| Nome | A cosa serve |
|---|---|
| `ADMIN_KEY` | chiave dell'amministratore (vale anche come PIN di ogni squadra) |
| `TEAM_PINS` | PIN delle squadre, es. `{"1":"1111","9":"4321"}` |
| `GITHUB_TOKEN`, `GITHUB_REPO` | salvataggio permanente di formazioni e sviluppi nel repository (`GITHUB_REPO=MattErbi/fantaf1-2027-`) |
| `OPENF1_USERNAME`, `OPENF1_PASSWORD` | abbonamento OpenF1 per i dati in tempo reale (facoltativo) |

Senza abbonamento OpenF1 i dati di una sessione arrivano a sessione finita: il pitwall funziona in replay.

## Sviluppo
```
npm start          # http://localhost:3000
npm install && npm test
```
