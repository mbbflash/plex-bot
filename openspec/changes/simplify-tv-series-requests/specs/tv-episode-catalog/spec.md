## ADDED Requirements

### Requirement: Identità e date del catalogo

Il sistema SHALL risolvere una serie TMDB attraverso il suo IMDb ID esatto e SHALL conservare provenienza e timestamp dei dati. Ogni episodio SHALL avere numerazione validata e prima data di uscita quando nota. Date future o nulle SHALL NOT essere trattate come uscite. Una data senza orario SHALL entrare nell'aggiornamento automatico soltanto dal giorno seguente in Europe/Rome; nel giorno indicato SHALL essere presentata come prevista oggi e selezionabile manualmente. Il sistema SHALL distinguere uscita originale, caricamento Plex e disponibilità italiana, senza dedurre quest'ultima dal catalogo.

#### Scenario: Identità ambigua

- **WHEN** il lookup IMDb non identifica univocamente una serie
- **THEN** il catalogo è non verificabile e il bot permette selezione manuale senza scegliere una serie per somiglianza del titolo

#### Scenario: Date incerte

- **WHEN** E07 ha data trascorsa, E08 futura ed E09 nulla
- **THEN** soltanto E07 è candidato all'aggiornamento automatico e gli altri conservano il proprio stato

#### Scenario: Uscita nella giornata corrente

- **WHEN** E07 ha solo una data uguale alla giornata corrente Europe/Rome
- **THEN** il bot indica uscita prevista oggi senza affermare che sia già uscito e consente la scelta esplicita

### Requirement: Confronto attendibile fra uscite e Plex

Il sistema SHALL calcolare gli episodi usciti assenti come differenza fra elenco catalogo attendibile e unione delle librerie autorizzate Plex. SHALL includere episodi finali e buchi intermedi, senza considerare il massimo indice presente come totale stagione. SHALL distinguere copertura sconosciuta, episodi mancanti, aggiornata alle uscite e stagione completa. «Completa» SHALL richiedere elenco affidabile, conclusione verificata della stagione e presenza di tutti gli episodi pertinenti. Numerazioni incompatibili SHALL produrre stato incerto. Audio/qualità richiesti SHALL essere verificati separatamente oppure indicati come non verificati.

#### Scenario: Episodi finali mancanti

- **WHEN** Plex contiene S03 E01–E06 e il catalogo attendibile riporta E01–E08 già usciti
- **THEN** il fabbisogno automatico è E07–E08 e il testo non dice nessuno mancante

#### Scenario: Buchi e finali

- **WHEN** Plex contiene E01, E02, E04–E06 e sono usciti E01–E08
- **THEN** aggiorna stagione propone E03, E07 ed E08

#### Scenario: Stagione in corso

- **WHEN** tutti gli episodi usciti sono presenti ma non è verificata la conclusione della stagione
- **THEN** il bot dice aggiornata alle uscite senza dichiarare stagione completa

#### Scenario: Episodi su librerie diverse

- **WHEN** due librerie autorizzate contengono rispettivamente E01–E04 ed E05–E08
- **THEN** il confronto considera E01–E08 presenti senza duplicazioni

#### Scenario: Numerazione incompatibile

- **WHEN** una stagione Plex contiene una numerazione assoluta non riconciliabile con il catalogo
- **THEN** il bot non genera mancanti automaticamente e propone selezione manuale

### Requirement: Degrado e costo limitato del catalogo

Il sistema SHALL applicare timeout, cache e budget di chiamate definiti nel design. Errori, rate limit, credenziale assente o dati incompleti SHALL permettere richieste manuali esplicite con avviso. Il sistema SHALL NOT usare dati scaduti per dichiarazioni definitive né inventare episodi o stagioni. Le credenziali SHALL restare fuori da log e repository e l'interfaccia SHALL attribuire TMDB secondo i requisiti del provider.

#### Scenario: Provider indisponibile

- **WHEN** TMDB restituisce timeout o rate limit
- **THEN** la scheda indica il limite e consente di scegliere E07–E08 manualmente o una richiesta stagionale non verificata

#### Scenario: Piano congelato

- **WHEN** dopo il riepilogo per E07–E08 il catalogo aggiunge E09
- **THEN** la conferma conserva E07–E08 e non include E09
