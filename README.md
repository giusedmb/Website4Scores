# Segnapunti Web

Segnapunti per Burraco, Scopa, Briscola, Bisca, Ciccopaolo, Scala 40 e per qualsiasi altro gioco a punti. HTML, CSS e JavaScript senza build, pensato prima di tutto per il telefono.

- **Una sola preparazione** per tutti i giochi: chi gioca, a quanto si arriva. Ricorda l'ultima scelta.
- **Annulla** dopo ogni modifica, mani modificabili, rivincita con un tocco a fine partita.
- **Cronologia** delle partite e delle vittorie di ogni giocatore.
- Lo schermo resta acceso durante la partita. Funziona anche senza rete, dopo la prima apertura.
- Tema chiaro e scuro, secondo il telefono.
- I dati restano nel browser (`localStorage`, chiave `scorekeeper_state`). Le partite salvate dalla versione precedente si aprono ancora.

## Regole usate

| Gioco | Punti |
| :--- | :--- |
| **Burraco** | 2 o 3 da soli, 4 a coppie. A 505, 1005, 2005 o altro. Pulito 200, semipulito 150, sporco 100. Jolly 30, pinella 20, asso 15, dall'8 al K 10, dal 3 al 7 5. Chiusura +100, pozzetto non preso −100. |
| **Scopa** | Carte, denari, primiera, settebello, scope, napola. A 11, 21 o altro. |
| **Ciccopaolo** | Come la Scopa, in 2 o 3, più coppia +3, meno di 9 +2, ciccopaolo +8. Botta secca o alla meglio di 3. |
| **Briscola** | 120 punti per mano, vince chi supera 60. |
| **Bisca** | A vite, con rientro. Vince l'ultimo rimasto. |
| **Scala 40** | Chi chiude 0, non aperto 100. Jolly 25, asso 11, figure 10. Si rientra col punteggio più alto ancora in gioco. |
| **Punti liberi** | Punti per giocatore a ogni mano, anche negativi. |

## Burraco dalla foto

Nella mano di Burraco si può fotografare le carte calate o quelle rimaste in mano. L'app mostra le carte lette, si correggono quelle sbagliate e solo dopo si accettano i punti. Il conteggio è fatto dall'app, il modello legge soltanto le carte.

La funzione `api/scan.js` usa modelli gratuiti tramite [Groq](https://console.groq.com) e [OpenRouter](https://openrouter.ai). Per attivarla, in Vercel: **Settings, Environment Variables**

| Variabile | Valore |
| :--- | :--- |
| `GROQ_API_KEY` | consigliata: chiave gratuita di console.groq.com, con un limite solo tuo |
| `OPENROUTER_API_KEY` | riserva: chiave di openrouter.ai, modelli condivisi e spesso occupati. Basta una delle due |
| `SCAN_MODELS` | facoltativa: altri modelli, separati da virgola, al posto di quelli predefiniti |

Senza la chiave tutto il resto funziona e la foto dice che non è attiva. La foto viene inviata a Groq oppure a OpenRouter e al fornitore del modello, il sito non la conserva. I modelli gratuiti sono condivisi con tutti gli utenti di OpenRouter e spesso sono occupati: la funzione continua a chiedere per quasi un minuto, poi invita a riprovare o a scrivere i punti.

## Sviluppo

```bash
python3 -m http.server 8000   # il sito, senza la funzione per le foto
node --test test/*.test.js    # i test
```

`js/core.js` stato e componenti, `js/app.js` schermate comuni, `js/games/` un file per gioco, `css/tokens.css` tutti i colori. Le regole per scrivere un gioco sono in `DESIGN.md`. Vercel pubblica la cartella così com'è.
