## Why

Un risultato positivo nella ricerca Plex per titolo interrompe il fallback anche quando altre librerie non hanno restituito la serie. La copertura può quindi dichiarare assente un episodio disponibile in una copia con titolo diverso o in una libreria la cui ricerca è fallita.

## What Changes

- Per le serie, ricavare tutte le copie dall'inventario completo valido e unirvi eventuali corrispondenze rapide più recenti prima di leggere gli episodi.
- Considerare non verificabile la copertura se inventario o lettura di una copia autorizzata non sono disponibili entro il budget; non presentare come mancanti episodi dedotti da una lettura parziale.
- Conservare separazione delle copie nel risultato e unione degli episodi nella presentazione stagionale.
- Conservare la scorciatoia di presenza per i film, precisando che i dettagli del percorso rapido elencano le copie trovate e non garantiscono l'elenco esaustivo.
- Aggiornare cache e test affinché una copertura parziale non venga riutilizzata come autorevole.

Non-goal: cambiare whitelist, identificazione IMDb, durata dei budget o determinare la completezza editoriale di una stagione.

## Capabilities

### New Capabilities

Nessuna.

### Modified Capabilities

- `plex-availability`: distinguere prova di presenza e copertura completa delle copie note nell'inventario valido.

## Impact

`CachedPlexAvailability`, politica della cache, test con più librerie e integrazione con schede serie. Nessuna nuova infrastruttura. Può aumentare i controlli `unknown` a freddo, entro gli stessi budget. È indipendente dalle change sullo storage; va integrata prima di `preserve-season-request-intent`.
