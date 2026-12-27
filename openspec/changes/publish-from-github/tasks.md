# Tasks

## 1. Comandi di pubblicazione

- [x] 1.1 Leggere i valori dai segreti quando il comando gira su GitHub
- [x] 1.2 Accettare un token limitato a un solo Worker, senza leggere dati dell'intero account
- [x] 1.3 Togliere dai messaggi pubblici l'uscita di Wrangler e l'indirizzo dell'account di servizio Google

## 2. Workflow

- [x] 2.1 Scrivere il controllo che ammette solo la punta di `main`, già provata per la produzione, con i test
- [x] 2.2 Scrivere `publish.yml` con controlli, ambienti, loghi e pubblicazione
- [x] 2.3 Verificare con un test che il workflow passi tutti i valori degli esempi `.env`

## 3. Documentazione e verifiche

- [x] 3.1 Scrivere la guida e aggiornare `AGENTS.md` e `docs/ci-cd.md`
- [x] 3.2 Eseguire `npm run check`, la validazione OpenSpec e la revisione di sicurezza

Dopo l'unione, a cura di chi mantiene il progetto:

- rendere pubblica la repository, creare regola, ambienti e segreti
- provare il primo avvio sul bot di prova, poi il primo rilascio di produzione
