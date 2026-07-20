## MODIFIED Requirements

### Requirement: Link IMDb localizzati e identità canonica

Il sistema SHALL usare l'IMDb ID `tt...` come identità canonica del contenuto e SHALL generare per la presentazione il link assoluto `https://www.imdb.com/it/title/<imdb-id>/`. Ogni messaggio inviato a un utente o al canale amministrativo che presenta il link IMDb di un titolo SHALL usare questa variante italiana, inclusi conferme, prompt, retry, cronologia, notifiche e messaggi amministrativi. La localizzazione del link SHALL NOT modificare la chiave usata per persistere o deduplicare le righe nuove o storiche. I collegamenti alla homepage generale di IMDb che non identificano un titolo SHALL NOT essere soggetti a questo requisito.

#### Scenario: Generazione del link italiano

- **WHEN** il sistema deve mostrare il contenuto con IMDb ID `tt33764258`
- **THEN** genera `https://www.imdb.com/it/title/tt33764258/`

#### Scenario: Prompt utente con link di un titolo

- **WHEN** il bot invia un prompt che identifica il titolo IMDb `tt33764258`
- **THEN** il messaggio contiene `https://www.imdb.com/it/title/tt33764258/` e non presenta `imdb.com/title/tt33764258` come URL legacy

#### Scenario: Messaggio nel canale amministrativo

- **WHEN** il bot crea o rigenera il messaggio amministrativo per l'IMDb ID `tt33764258`
- **THEN** il campo `Richiede` mostra `https://www.imdb.com/it/title/tt33764258/`

#### Scenario: Deduplicazione con una riga storica

- **WHEN** una nuova interazione usa il link italiano per un IMDb ID già salvato come `imdb.com/title/<imdb-id>`
- **THEN** il sistema riconosce la stessa identità canonica e non crea un duplicato a causa della variante dell'URL

#### Scenario: Persistenza retrocompatibile

- **WHEN** una nuova richiesta viene salvata sullo Sheet
- **THEN** la chiave `id` mantiene il formato interno previsto senza essere modificata dalla variante italiana mostrata nei messaggi
