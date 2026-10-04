## Context

L'handler intercetta `/start`, `/help` e `/matflixstatus` prima delle risposte, ma `/richieste`, `/dona` e `/resend` dopo. Un comando inviato con `reply_to_message` può perciò raggiungere IMDb o `parseSeason`.

## Goals / Non-Goals

**Goals:** un comando ha lo stesso effetto con e senza reply; nessuna chiamata IMDb/Plex provocata dal parsing di un comando come titolo o stagione.

**Non-Goals:** implementare nuovi comandi, modificare permessi, aggiungere stato conversazionale o richiedere uno username per consultare i comandi.

## Decisions

1. **Un solo passaggio comandi all'inizio.** Estrarre o riordinare il dispatch di tutti i comandi supportati prima di selezioni testuali legacy e risposte ai prompt. Il dispatch restituisce se il messaggio è stato gestito, evitando duplicazioni delle implementazioni.
2. **Token di comando iniziale.** Riutilizzare la semantica corrente case-insensitive, suffisso opzionale `@nome_bot` e separatore spazio/fine messaggio. Un token iniziale `/nome` sconosciuto va al fallback dei comandi, non alla ricerca. Il testo normale che contiene uno slash altrove continua a essere un titolo. Non reinterpretare come comando stringhe prive di un token iniziale valido.
3. **Argomenti invariati.** `/resend tt1234567 S03` conserva il parser attuale e seleziona una stagione indipendentemente dal prompt. Gli errori di argomento restano nel percorso del comando; non si tenta una ricerca alternativa. Non introdurre controlli di autorizzazione in questa correzione.
4. **Matrice di regressione.** Per ciascun comando: senza reply, reply a prompt film, serie, stagione e prompt riproposto dopo errore; includere suffisso, maiuscole e argomenti. Controllare l'effetto previsto e l'assenza di chiamate di ricerca incidentali. Verificare normali titoli e input `S00`, `3`, `stagione 3`.

## Risks / Trade-offs

- [Titolo che inizia con una sintassi di comando] → Trattarlo coerentemente come comando; non cercarlo implicitamente. I normali titoli con slash interno restano accettati.
- [Interferenza con `add-about-command`] → Documentare che ogni nuovo comando deve essere inserito nel dispatch iniziale, senza implementare `/about` in questa change.

## Migration Plan

Nessuna migrazione. Test e `npm run check`, integrazione via PR a `develop` e release ordinaria. Rollback tramite revert e nuova release, senza operazioni sui dati.

## Open Questions

Nessuna.
