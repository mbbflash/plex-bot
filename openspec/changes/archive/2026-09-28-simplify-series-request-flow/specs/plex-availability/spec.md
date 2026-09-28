## MODIFIED Requirements

### Requirement: Avanzamento di una serie presente

Quando una serie risulta presente, il sistema SHALL leggere con paginazione completa i suoi episodi e SHALL restituire separatamente per ogni libreria:

- stagioni regolari disponibili;
- episodio regolare numericamente più avanzato, ordinato per coppia `(parentIndex, index)`, e la sua data `addedAt`;
- eventuale numero di episodi speciali con `parentIndex = 0`;
- per ogni stagione, l'elenco ordinato e senza duplicati degli indici degli episodi numerati.

#### Scenario: Serie con più stagioni e speciali

- **WHEN** una serie contiene episodi regolari fino a stagione 3 episodio 4 e due episodi nella stagione 0
- **THEN** il messaggio mostra le stagioni `S01, S02, S03`, “Ultimo episodio caricato: S03E04”, la data di aggiunta di `S03E04` e “Speciali disponibili: 2”

#### Scenario: Episodio precedente aggiunto più recentemente

- **WHEN** `S01E02` è stato aggiunto dopo `S03E04`
- **THEN** il sistema continua a indicare `S03E04` e la data `addedAt` di `S03E04`, perché “ultimo episodio” significa episodio numericamente più avanzato

#### Scenario: Serie presente in più librerie

- **WHEN** lo stesso ID IMDb compare in due librerie serie autorizzate con coperture diverse
- **THEN** il risultato contiene due voci separate senza fondere stagioni o episodi tra le librerie

#### Scenario: Serie con soli speciali

- **WHEN** una serie presente contiene soltanto episodi con `parentIndex = 0`
- **THEN** il messaggio indica che sono disponibili soltanto speciali e non inventa un episodio regolare più avanzato

#### Scenario: Indici degli episodi di una stagione

- **WHEN** la stagione 3 contiene episodi con `index` 1, 2, 3, 5 e un duplicato di 2
- **THEN** l'avanzamento della stagione 3 riporta gli indici `[1, 2, 3, 5]`
