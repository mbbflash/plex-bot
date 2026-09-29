## 1. Prerequisiti e modello

- [ ] 1.1 Verificare l'integrazione di identità stabile e repository transazionale; riallineare il delta lifecycle alla versione prodotta da `serialize-request-mutations`.
- [ ] 1.2 Aggiungere stati di consegna, tentativi, claim, riferimento e payload riproducibile; creare richiesta e lavoro admin nella stessa transazione.
- [ ] 1.3 Definire classificazione delle richieste legacy: riferimenti verificati delivered, aperte senza riferimento pending, chiuse escluse dal recupero.

## 2. Protocollo di consegna

- [ ] 2.1 Implementare il servizio condiviso di claim, invio senza pulsanti, associazione condizionale e attivazione della tastiera.
- [ ] 2.2 Gestire riferimento noto, risposta Telegram persa, lease scaduto e chiusura concorrente senza rendere valide più copie.
- [ ] 2.3 Aggiornare creazione, join e already-joined con recupero della stessa istanza e messaggi distinti per registrata/inoltrata.
- [ ] 2.4 Collegare `/resend` al medesimo servizio e renderer, conservando contesto stagionale e invalidando il vecchio riferimento.

## 3. Recupero e operatività

- [ ] 3.1 Implementare worker a batch limitati, backoff e cinque tentativi massimi; rendere riattivabili i lavori failed con azione esplicita.
- [ ] 3.2 Configurare invocazione EventBridge, permessi minimi, metriche e allarme operativo indipendente da Telegram.
- [ ] 3.3 Documentare rollout, classificazione legacy, recupero manuale e rollback con conservazione dell'outbox.

## 4. Verifica e integrazione

- [ ] 4.1 Testare errori prima e dopo commit, invio, associazione e attivazione; verificare che l'utente non riceva conferme false.
- [ ] 4.2 Testare recupero automatico dopo cold start, retry dell'utente già iscritto, due worker concorrenti e chiusura durante il recupero.
- [ ] 4.3 Verificare contesto stagionale riprodotto, esaurimento tentativi e logging best-effort dei film già presenti.
- [ ] 4.4 Eseguire `npm run check`, validare OpenSpec e integrare via PR a `develop` dopo `Quality checks`; pianificare separatamente la release ordinaria.
