> **Vincolo attuale del progetto — 4 ottobre 2026:** Google Sheets resta l’archivio operativo; DynamoDB non è previsto per ora per scelta intenzionale. L’obiettivo di questa correzione resta valido, ma la variante descritta qui dipende da `serialize-request-mutations` e dalla sua ipotesi futura di DynamoDB. Prima di applicare le attività o sincronizzare i delta, rivedere persistenza e dipendenze per renderle compatibili con Sheets oppure rivalutare esplicitamente la scelta architetturale. La richiesta originaria di creare proposte non autorizza una migrazione.

## Why

Il pulsante stagionale conserva solo titolo e stagione: dopo un aggiornamento Plex una richiesta di episodi mancanti può diventare una richiesta di nuovi episodi. Anche l'accodamento riscrive il significato amministrativo della richiesta originaria senza una scelta esplicita.

## What Changes

- Associare ai pulsanti un'intenzione persistente: stagione assente, episodi mancanti, nuovi episodi oltre una soglia o richiesta generica non verificata.
- Confrontare il controllo finale con quanto visto dall'utente; se il significato cambia, mostrare lo stato aggiornato e chiedere una nuova conferma prima di creare o accodare.
- Non inoltrare una nuova richiesta quando il fabbisogno rappresentato dal pulsante risulta già soddisfatto.
- Conservare l'intenzione accettata sulla richiesta; un join aggiorna la copertura osservata senza sovrascriverla. Esigenze diverse richiedono consenso esplicito all'ampliamento della richiesta stagionale.
- Convertire i pulsanti legacy privi di intenzione e quelli scaduti in una scheda aggiornata da confermare.

Non-goal: verificare calendari di uscita, richiedere episodi individuali come righe separate o cambiare la distinzione tra richiesta di serie intera e stagione.

## Capabilities

### New Capabilities

Nessuna.

### Modified Capabilities

- `season-requests`: significato persistente dei pulsanti, riconferma, dati amministrativi e compatibilità legacy.

## Impact

Schede e callback stagionali, dominio delle intenzioni, repository dei contesti, record della richiesta e log. Dipende da `verify-complete-series-coverage` per il confronto affidabile e da `serialize-request-mutations` per persistenza e ampliamenti atomici, riusando le identità di `bind-admin-actions-to-request-instance`. I token devono funzionare dopo un cold start e restare entro 64 byte di callback Telegram.
