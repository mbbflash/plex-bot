# usage-limits Specification

## Purpose

Impedire che una sola persona occupi tutto lo spazio del bot, con soglie molto sopra l'uso normale.

## Requirements

### Requirement: Limiti per persona

Il bot SHALL ammettere per ogni persona al massimo 40 richieste aperte, 40 richieste nuove in 24 ore, 60 stagioni seguite e 15 problemi aperti. Superato un limite SHALL spiegare in parole semplici che cosa è successo, senza salvare altro e senza modificare ciò che esiste.

#### Scenario: Troppe richieste aperte

- **WHEN** una persona con 40 richieste aperte ne chiede un'altra
- **THEN** la richiesta non viene creata e il messaggio porta alle sue richieste

#### Scenario: Uso normale

- **WHEN** una persona chiede pochi titoli al giorno
- **THEN** non incontra alcun limite

### Requirement: Esigenze di una stagione

Nella stessa richiesta di stagione ogni persona SHALL occupare al massimo 4 esigenze e 400 episodi, così che resti spazio per gli altri.

#### Scenario: Quinta esigenza della stessa persona

- **WHEN** una persona con 4 esigenze chiede altri episodi precisi della stessa stagione e ne ha già una compatibile aperta
- **THEN** gli episodi si aggiungono a quella, entro il limite
