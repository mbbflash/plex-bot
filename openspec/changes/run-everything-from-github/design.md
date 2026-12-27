# Design

## Context

La prova usa il segreto del webhook, che nasce a ogni pubblicazione e non si conserva. Il controllo della produzione chiede già un'esecuzione riuscita di `publish.yml` per lo stesso commit. I log di GitHub sono pubblici.

## Goals / Non-Goals

**Goals:** nessun passo ordinario che richieda il computer; nessuna condizione nuova da mantenere; nessun dato nei log.

**Non-Goals:** ripristino e importazione del database da GitHub, che scrivono dati veri e mostrano ID; backup, la cui chiave privata resta fuori da GitHub; Plex e gli originali dei file `.env`.

## Decisions

- **La prova sta nello stesso comando che pubblica.** Ha già il segreto del webhook e non pubblica due volte. L'esecuzione diventa verde solo alla fine della prova, quindi il controllo esistente la richiede senza modifiche, e la coda esistente impedisce a un'altra pubblicazione di accavallarsi. Un workflow separato avrebbe richiesto di conservare il segreto o di pubblicare di nuovo.
- **Due giri a bot sveglio e una sola attesa.** I cinque giri e le sei attese di tre minuti servivano a misurare i tempi. Per sapere se funziona bastano due giri e una ricerca a bot scaricato, l'operazione che rilegge più dati.
- **Titoli che non esistono.** Un titolo vero può essere già su Plex, e allora il bot risponde bene senza creare nulla. Con ID inventati la richiesta nasce sempre, anche con Plex spento. Il bot conta già nei log ogni consegna nel canale; ne servono quattro, e quelle del secondo giro provano anche l'annullo del primo.
- **Qualsiasi errore ferma.** Prima fino a due operazioni fallite passavano; come condizione per la produzione non andrebbe bene. Ripetere costa pochi minuti.
- **Errori contati da `wrangler tail`.** Il token Editor limitato a un Worker lo ammette secondo la documentazione di Cloudflare, quindi non serve un permesso nuovo. Il testo dei log non viene conservato. Log vuoti o interrotti valgono come prova non riuscita. Non conta la conferma di un tocco simulato, che Telegram rifiuta sempre.
- **Plex spento non ferma la produzione.** Il bot deve funzionare anche allora, e lo stato di Plex dipende da un computer di casa. Si chiede a Plex direttamente alla fine della prova; il riepilogo lo segnala e chi pubblica decide se ripetere. Se la prova fallisce resta rossa anche con Plex spento.
- **Release in un lavoro a parte**, il solo con permesso di scrittura e senza segreti. Se tag o release esistono già non cambiano.
- **Controllo del bot vero in un altro lavoro**, di 32 minuti, così comprende un giro dei lavori periodici. Non può annullare la pubblicazione né ritardare la release, e una correzione urgente non lo aspetta.

## Risks / Trade-offs

- Un problema momentaneo di Telegram o di Cloudflare rende rossa una prova buona → si rilancia l'esecuzione.
- Il lavoro della release esegue strumenti installati da npm con un permesso di scrittura → versioni bloccate, nessuno script di installazione, permesso passato solo all'ultimo passo; `main` resta protetto dalla sua regola.
- I permessi del token per i log non sono ancora provati dal vero → il primo tentativo è sul bot di prova.
- Con meno ripetizioni i tempi mostrati sono indicativi.

## Migration Plan

Unire dopo il rilascio in corso. La prima esecuzione su `main` prova da sola il bot di prova. Per tornare indietro basta togliere `--exercise` e i due lavori da `publish.yml`.
