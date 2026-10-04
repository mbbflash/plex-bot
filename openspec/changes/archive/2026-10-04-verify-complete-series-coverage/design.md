## Context

`CachedPlexAvailability.find` usa `quick` se non vuoto e salta l'inventario. Per una serie, trovare una copia non prova di aver trovato tutti gli episodi delle altre librerie. Le funzioni di dominio uniscono correttamente gli episodi, ma possono ricevere dati incompleti.

## Goals / Non-Goals

**Goals:** nessun buco dedotto da una ricerca parziale; stesso stato stagionale con e senza titolo IMDb in cache; budget e whitelist invariati.

**Non-Goals:** conoscere episodi non ancora caricati, garantire freschezza oltre il TTL esistente, migrare lo storage o ridisegnare le schede.

## Decisions

1. **Serie sempre riconciliate con l'inventario valido.** La ricerca rapida resta un suggerimento positivo. Caricare/riusare l'inventario completo del server e selezionare tutte le copie dello stesso IMDb ID nelle librerie serie autorizzate. Unire anche candidati rapidi non ancora nell'inventario, deduplicando per `(libraryId, ratingKey)`. La ricerca rapida da sola non autorizza un risultato `present` con copertura stagionale.
2. **Copertura tutta verificata oppure unknown.** Leggere con paginazione gli episodi di ogni copia selezionata entro il budget comune. Un errore su una copia, sull'inventario o sulla validazione produce `unknown`: nessuna lista parziale deve alimentare `seasonState`. L'attuale fallback utente consente comunque una richiesta non verificata. Introdurre un ulteriore stato "presente ma copertura parziale" richiederebbe un contratto più ampio senza essere necessario a questa correzione.
3. **Film con prova positiva rapida.** Per i film basta una copia per bloccare una richiesta superflua. Conservare il percorso rapido e correggere la specifica dei dettagli: elenco delle copie trovate, esaustivo solo quando costruito dall'inventario. L'assenza rimane provata esclusivamente dall'inventario.
4. **Cache coerente.** Memorizzare `present` per serie soltanto dopo riconciliazione e lettura complete; gli unknown mantengono la politica di cooldown corrente. `skipRecent` rilegge gli episodi ma può riusare l'inventario valido, `forceRefresh` rinnova l'inventario anche in presenza di un match rapido. Il TTL definisce esplicitamente la finestra di staleness: una copia nuova non trovata dalla ricerca rapida può comparire solo al refresh.
5. **Regressioni guidate dal difetto.** Simulare libreria A con E01/E03 e B con E02 e titolo diverso, quindi fallimento della sola ricerca in B. Con inventario valido e letture riuscite nessun episodio è mancante. Con inventario o episodi B indisponibili il risultato è unknown. Conservare test dei film veloci, cold start e deadline.

## Risks / Trade-offs

- [Maggiore costo al primo controllo di una serie] → Riutilizzare refresh condiviso, cache inventario e budget già esistenti; non aumentare timeout per nascondere la latenza.
- [Più esiti unknown] → È preferibile un avviso di verifica non riuscita a una dichiarazione falsa di episodi mancanti.
- [Inventario valido ma non istantaneo] → Documentare la garanzia entro TTL; non chiamarla fotografia in tempo reale.

## Migration Plan

Nessuna migrazione dati. Integrare tramite PR a `develop`, rilasciare via `develop` → `main` e verificare serie in più librerie e film presente. Rollback tramite revert rilasciato normalmente; non cambiare whitelist o credenziali. Coordinare i delta con la change già aperta `resolve-plex-endpoint-dynamically`, che tratta la risoluzione dell'endpoint e non questa copertura.

## Open Questions

Nessuna. I valori di budget e TTL rimangono quelli del codice esistente.
