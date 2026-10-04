## Context

`series-season:<imdb>:<season>` perde il motivo del clic. `seasonRequestKind` lo ricalcola da Plex e un join rigenera il log con il nuovo motivo. La change usa copertura verificata da `verify-complete-series-coverage` e writer unico serializzato su Sheets da `serialize-request-mutations`.

## Goals / Non-Goals

**Goals:** l'inoltro corrisponde alla scelta mostrata, i cambiamenti richiedono consenso e le richieste aperte conservano i fabbisogni accettati.

**Non-Goals:** sapere quanti episodi siano usciti, chiudere automaticamente richieste aperte o creare righe per episodio. Una richiesta stagionale rimane una sola istanza aperta per `(IMDb ID, season)`.

## Decisions

1. **Intenzione e osservazione distinte.** Contesto immutabile con IMDb, stagione, `kind` (`absent-season`, `missing-episodes`, `new-episodes`, `unverified`), lista completa dei buchi o episodio-soglia, stato osservato e istante. I buchi restano tutti nel contesto anche quando l'interfaccia ne mostra al massimo dieci. La copertura riletta è un campo separato e non modifica retroattivamente l'intenzione.
2. **Token persistente.** Callback `sr:<token>` con token UUID casuale; contesto salvato in una scheda `season_contexts` di Google Sheets prima di pubblicare il pulsante. Associare il contesto alla chat e validarne campi e scadenza applicativa di 24 ore. Il token-only resta entro 64 byte. La scadenza è verificata ad ogni clic; la pulizia dei contesti scaduti è manutenzione periodica esplicita in Sheets, non TTL del database.
3. **Confronto al clic.** Se i buchi originari rimangono tutti e non emergono nuovi buchi, inoltrare quell'intenzione; variazioni di data o libreria sono irrilevanti. Se restano solo alcuni buchi, cambia la soglia dei nuovi episodi, compare una stagione prima assente o emergono altri buchi, mostrare una scheda aggiornata e un nuovo token senza mutare richieste. Se tutti i buchi scelti risultano disponibili, comunicare che il fabbisogno è soddisfatto, senza creare righe `completata`. Per "nuovi episodi dopo E07", l'arrivo di E08 richiede una nuova scelta prima di chiedere oltre E08: il bot non presume quale episodio l'utente intendesse.
4. **Plex unknown.** Un controllo finale sconosciuto non prova un cambiamento: conservare l'intenzione già espressa e inoltrare con avviso non verificato. Un pulsante nato generico può inoltrare genericamente se resta unknown; se diventa verificabile mostrare la scheda specifica da confermare. Nessuna rietichettatura silenziosa.
5. **Deduplicazione senza perdita semantica.** Persistenza delle intenzioni accettate sull'istanza con i relativi richiedenti. Intenzione equivalente o interamente contenuta in quelle esistenti: join ordinario. Intenzione diversa: presentare "Aggiungi questa esigenza alla richiesta Sxx già aperta" e richiedere conferma esplicita, poi unire atomicamente intenzioni e utente. Il log mostra le esigenze distinte e la copertura aggiornata. L'admin completa l'istanza per l'insieme delle esigenze; non implementare completamenti parziali.
6. **Idempotenza e legacy.** La riconsegna della stessa callback riprende l'esito persistito; un token consumato per creare una richiesta non genera una riapertura dopo chiusura. Token scaduto o mancante: nessuna mutazione, invito a riaprire la scheda. `series-season:` legacy apre una scheda attuale da confermare; gli altri pulsanti di navigazione conservano il percorso. Le richieste legacy senza intenzione sono etichettate generiche, mai ricostruite dal Plex attuale.
7. **Compatibilità del log recuperabile.** Il payload di consegna trasporta intenzioni persistite e copertura separata. Se `recover-request-log-delivery` viene implementata prima, aggiornare il suo renderer senza sostituire le intenzioni con `seasonRequestKind` al retry. `/resend` usa gli stessi dati.

## Risks / Trade-offs

- [Una conferma in più quando Plex cambia] → Mantenerla soltanto per cambiamenti semantici; il percorso stabile resta a un clic.
- [Nuova persistenza per i pulsanti] → Token compatti, scadenza esplicita, pulizia dei contesti scaduti e fallback dopo cold start.
- [Accodamento a esigenze differenti] → Consenso all'ampliamento e lista leggibile nel log; non fondere implicitamente motivi diversi.

## Migration Plan

Distribuire dopo copertura completa e repository atomico. Campi opzionali sullo storico; nessuna ricostruzione inventata. I pulsanti vecchi restano navigabili ma richiedono riconferma. Verificare buchi colmati, nuova soglia, unknown, riavvio, accodamento e `/resend`. Rollback tramite release compatibile che sa riconoscere il nuovo prefisso e rimanda alla scheda, conservando i dati persistiti.

## Open Questions

Nessuna decisione bloccante: l'ampliamento esplicito mantiene la deduplicazione stagionale esistente. La formulazione definitiva dei testi italiani viene verificata nei test di interazione.

## Sheets implementation

Persist contexts in a dedicated `season_contexts` tab (token, chat_id, expires_at, payload). Batch contexts before publishing a card. Persist accepted needs and their users in the optional `season_intents` JSON cell. Context consumption is recorded in durable request action history, so expiration/cleanup cannot reopen a closed instance. Widening consent binds the exact request_id; the single writer rereads and merges the current row without replacing concurrent accepted needs. No DynamoDB, distributed CAS or automatic TTL is required or claimed. Existing outbox fields retain delivery snapshots; retries and resend render accepted needs independently of coverage. Prepare headers and the context tab before a future release; no operational sheet writes during this development task.
