# free-plan-limits Specification

## Purpose

Avvisare chi gestisce il bot prima che finisca il piano gratuito di Cloudflare.

## Requirements

### Requirement: Controllo dei consumi

Con un token di sola lettura configurato il bot SHALL leggere ogni cinque minuti i consumi dell'intero account su richieste, attivazioni, durata, righe lette, righe scritte e spazio. Senza token la funzione SHALL restare spenta e il resto del bot SHALL funzionare normalmente.

#### Scenario: Token assente

- **WHEN** il token non è configurato
- **THEN** il bot non interroga Cloudflare e non manda avvisi sui consumi

### Requirement: Avvisi per livello

Il bot SHALL avvisare il canale amministrativo al 50%, al 90% e al 100% di ogni limite, al massimo una volta al giorno per livello, anche dopo un riavvio. Se un consumo supera più livelli insieme SHALL annunciare solo il più alto. L'avviso dello spazio occupato, che non riparte ogni giorno, SHALL ripetersi solo dopo che il consumo è sceso.

#### Scenario: Salto di livello

- **WHEN** un consumo passa dal 40% al 95%
- **THEN** arriva un solo avviso, quello del 90%

#### Scenario: Consumi illeggibili

- **WHEN** Cloudflare non fornisce i dati per sei ore
- **THEN** il canale viene avvisato che il controllo non funziona

### Requirement: Consumi su richiesta

`/limiti` nella chat amministrativa SHALL mostrare ogni limite con i consumi di oggi e di ieri e l'ora italiana in cui il conto riparte.

#### Scenario: Richiesta di un amministratore

- **WHEN** un amministratore invia `/limiti`
- **THEN** riceve tutti i limiti in un messaggio

#### Scenario: Dati non disponibili

- **WHEN** la lettura non riesce o manca il token
- **THEN** il bot spiega perché non può mostrare i consumi
