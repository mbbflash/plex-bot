> **Vincolo attuale del progetto — 4 ottobre 2026:** Google Sheets resta l’archivio operativo; DynamoDB non è previsto per ora per scelta intenzionale. L’obiettivo di questa correzione resta valido, ma la variante descritta qui dipende da `serialize-request-mutations` e dalla sua ipotesi futura di DynamoDB. Prima di applicare le attività o sincronizzare i delta, rivedere persistenza e dipendenze per renderle compatibili con Sheets oppure rivalutare esplicitamente la scelta architetturale. La richiesta originaria di creare proposte non autorizza una migrazione.

## 0. Vincolo architetturale attuale

- [ ] 0.1 Prima delle attività successive, ripianificare questa variante per mantenere Google Sheets come archivio operativo oppure recepire una nuova decisione esplicita di adottare DynamoDB; riallineare proposta, design, delta e dipendenze.

## 1. Prerequisiti e dominio

- [ ] 1.1 Verificare l'integrazione di `verify-complete-series-coverage` e `serialize-request-mutations`, preservando i delta storage già applicati.
- [ ] 1.2 Modellare intenzioni, snapshot della copertura e confronto semantico, inclusi buchi colmati/parziali, nuova soglia e unknown.
- [ ] 1.3 Aggiungere persistenza dei contesti con chat, token, scadenza applicativa di 24 ore e pulizia TTL; testare il limite di 64 byte e il fallback token-only.

## 2. Pulsanti e conferma

- [ ] 2.1 Generare contesti prima di pubblicare pulsanti della scheda serie e stagione, conservando tutti i buchi oltre il limite visivo di dieci.
- [ ] 2.2 Implementare il confronto finale: inoltro diretto se invariato, disponibilità se risolto, nuova scheda senza mutazioni se cambiato.
- [ ] 2.3 Mantenere l'intenzione originaria con avviso se il controllo finale è unknown; riconfermare una richiesta generica divenuta specifica.
- [ ] 2.4 Gestire callback legacy, contesto assente/scaduto, chat errata e token già consumato senza creare richieste involontarie.

## 3. Accodamento e log

- [ ] 3.1 Persistire le intenzioni accettate e i relativi utenti sull'istanza, con join equivalente senza sovrascrittura.
- [ ] 3.2 Implementare consenso esplicito all'ampliamento per esigenze diverse e unione atomica con controllo della versione.
- [ ] 3.3 Aggiornare log e resend distinguendo esigenze accettate, copertura osservata e richieste legacy generiche; integrare il renderer con l'outbox admin se presente.
- [ ] 3.4 Documentare che la chiusura admin riguarda l'insieme delle esigenze, senza completamenti parziali automatici.

## 4. Verifica e integrazione

- [ ] 4.1 Testare E04 colmato, E04/E06 parzialmente colmati, soglia E07→E08, stagione divenuta presente e buchi nuovi.
- [ ] 4.2 Testare join equivalente, ampliamento rifiutato/confermato, due ampliamenti concorrenti, cold start e riconsegna dopo chiusura.
- [ ] 4.3 Verificare scorciatoia invariata a un clic, speciali S00, unknown, callback legacy, lunghezza e formato del log con più esigenze.
- [ ] 4.4 Eseguire `npm run check` e validare OpenSpec; integrare via PR a `develop` con `Quality checks` riusciti e predisporre rollback compatibile con i nuovi token.
