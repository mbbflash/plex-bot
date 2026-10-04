## 1. Selezione completa delle copie

- [x] 1.1 Separare in `CachedPlexAvailability.find` la prova rapida di presenza dei film dalla costruzione della copertura delle serie.
- [x] 1.2 Riconciliare candidati rapidi e inventario completo valido per serie, deduplicando libreria/ratingKey.
- [x] 1.3 Leggere tutte le copie selezionate entro il budget comune e restituire unknown se inventario o episodi sono incompleti.

## 2. Cache e compatibilità

- [x] 2.1 Memorizzare soltanto coperture serie verificate e mantenere le politiche esistenti per unknown, refresh condiviso e cooldown.
- [x] 2.2 Verificare skipRecent con inventario caldo e forceRefresh con match rapido, senza aumentare budget o TTL.
- [x] 2.3 Preservare il percorso positivo rapido dei film e l'assenza autorevole; allineare i testi/documenti all'elenco delle copie effettivamente trovate.

## 3. Verifica e integrazione

- [x] 3.1 Aggiungere regressioni A=E01/E03, B=E02 con titolo differente e con errore della sola ricerca in B.
- [x] 3.2 Coprire inventario indisponibile, errore episodi in B, candidato rapido nuovo e copie duplicate.
- [x] 3.3 Verificare equivalenza della copertura con e senza titolo IMDb in cache e mantenere i test cold start/deadline e film veloce.
- [x] 3.4 Eseguire `npm run check` senza autenticazione Serverless e validare OpenSpec; coordinare i delta con `resolve-plex-endpoint-dynamically`.
      Checkpoint di integrazione e release: Integrare via PR a `develop` dopo `Quality checks`; prevedere verifica di una serie multi-libreria nella successiva release autorizzata.
