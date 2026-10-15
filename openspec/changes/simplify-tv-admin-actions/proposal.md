## Why

Il pannello amministrativo delle serie espone dettagli interni e sostituisce «Aggiunto» con una verifica Plex che non soddisfa le richieste italiane o generiche. La conferma manuale richiede risposte testuali incompatibili con il canale amministrativo e gli errori possono riempirlo di messaggi ripetuti.

## What Changes

- Ripristinare «Aggiunto» con riepilogo e conferma esplicita del contenuto e dell'audio richiesto.
- Gestire aggiunte parziali con selezione e conferma tramite pulsanti, anche nei canali, conservando il progresso per richiedente.
- Rendere «Controlla Plex» un controllo con esito esplicito e copertura aggiornata; non dedurre l'audio italiano dalla presenza.
- Distinguere richieste generiche ed episodi precisi nei log; conservare compatibilità dei vecchi pulsanti.
- Usare feedback callback senza messaggi di errore ripetuti nel canale; tollerare callback scadute e modifiche identiche.

## Capabilities

### New Capabilities

- `tv-admin-actions`: gestione amministrativa delle richieste episodiche tramite pulsanti, con conferme delimitate e compatibilità canale.

### Modified Capabilities

Nessuna. Il contratto amministrativo episodico viene descritto nella nuova capability, coerente con il modello v2 già implementato.

## Impact

Pannelli e callback Telegram, presentazione del log, contesti amministrativi persistiti su Google Sheets, test di flusso e documentazione operativa. Nessuna migrazione database o cambiamento al flusso film. Feature minor 2.6; integrazione tramite PR verso develop e release separata.
