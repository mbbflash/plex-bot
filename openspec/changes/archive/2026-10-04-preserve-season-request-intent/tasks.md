## 0. Vincolo architetturale attuale

- [x] 0.1 Ripianificare proposta, design, delta e dipendenze mantenendo Google Sheets e il writer unico già integrato.

## 1. Prerequisiti e dominio

- [x] 1.1 Verificare l'integrazione di `verify-complete-series-coverage` e `serialize-request-mutations`, preservando i delta storage già applicati.
- [x] 1.2 Modellare intenzioni, snapshot della copertura e confronto semantico, inclusi buchi colmati/parziali, nuova soglia e unknown.
- [x] 1.3 Aggiungere persistenza dei contesti con chat, token, scadenza applicativa di 24 ore e manutenzione manuale documentata dei contesti scaduti; testare il limite di 64 byte e il fallback token-only.

## 2. Pulsanti e conferma

- [x] 2.1 Generare contesti prima di pubblicare pulsanti della scheda serie e stagione, conservando tutti i buchi oltre il limite visivo di dieci.
- [x] 2.2 Implementare il confronto finale: inoltro diretto se invariato, disponibilità se risolto, nuova scheda senza mutazioni se cambiato.
- [x] 2.3 Mantenere l'intenzione originaria con avviso se il controllo finale è unknown; riconfermare una richiesta generica divenuta specifica.
- [x] 2.4 Gestire callback legacy, contesto assente/scaduto, chat errata e token già consumato senza creare richieste involontarie.

## 3. Accodamento e log

- [x] 3.1 Persistire le intenzioni accettate e i relativi utenti sull'istanza, con join equivalente senza sovrascrittura.
- [x] 3.2 Implementare consenso esplicito all'ampliamento per esigenze diverse e unione atomica con rilettura della stessa istanza sotto il writer unico.
- [x] 3.3 Aggiornare log e resend distinguendo esigenze accettate, copertura osservata e richieste legacy generiche; integrare il renderer con l'outbox admin se presente.
- [x] 3.4 Documentare che la chiusura admin riguarda l'insieme delle esigenze, senza completamenti parziali automatici.

## 4. Verifica e integrazione

- [x] 4.1 Testare E04 colmato, E04/E06 parzialmente colmati, soglia E07→E08, stagione divenuta presente e buchi nuovi.
- [x] 4.2 Testare join equivalente, ampliamento rifiutato/confermato, due ampliamenti concorrenti, cold start e riconsegna dopo chiusura.
- [x] 4.3 Verificare scorciatoia invariata a un clic, speciali S00, unknown, callback legacy, lunghezza e formato del log con più esigenze.
- [x] 4.4 Eseguire `npm run check` e validare OpenSpec; integrare via PR a `develop` con `Quality checks` riusciti e predisporre rollback compatibile con i nuovi token.
