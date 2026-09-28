## 1. Formatter della data e dell'età

- [x] 1.1 In `src/domain/plex-format.ts` aggiungere `formatElapsed(date, now)` con la scala a due unità del design (pochi istanti, minuti, ore, giorni e ore sotto 7 giorni, giorni sotto 60, mesi, anni; troncamento, singolare/plurale, date future → `pochi istanti fa`)
- [x] 1.2 Aggiungere `formatUploadDate(date, now)` → `il <data>[ alle HH:MM] (<età>)` con orario `Europe/Rome` sotto 7 giorni; `undefined` per date assenti o non valide
- [x] 1.3 Riscrivere `formatAddedAt` sopra `formatUploadDate`, rimuovendo `Intl.RelativeTimeFormat`
- [x] 1.4 Test in `tests/plex-format.test.ts` per ogni scenario di "Formato della data e dell'età di caricamento" e per il film (`8 anni fa`, film recente con orario, data assente); aggiornare le aspettative esistenti

## 2. Ultimo episodio caricato nel dominio

- [x] 2.1 In `src/domain/series-overview.ts` aggiungere `latestUpload(result)`: frontiera `(season, episode)` massima tra i `latestEpisode` delle voci serie, con il minimo `addedAt` valido tra le voci che hanno la stessa frontiera
- [x] 2.2 Aggiungere `seasonLatestUpload(result, season)`: episodio `seasonState(...).latest` con il minimo `addedAt` valido tra i `seasonProgress` delle librerie che hanno quell'episodio come ultimo
- [x] 2.3 In `seasonRequestKind` aggiungere ` (caricato <età>)` al tipo `🔄 nuovi episodi dopo Eyy` quando la data è disponibile (con `now` iniettabile per i test)
- [x] 2.4 Test in `tests/series-overview.test.ts`: più librerie con frontiere diverse e uguali, episodio precedente aggiunto più di recente, data assente, soli speciali, suffisso del tipo admin presente/assente e tipi invariati

## 3. Schede Telegram

- [x] 3.1 In `src/bot/series-card-view.ts` aggiungere la riga `🕒 Ultimo episodio caricato: SxxEyy, <data ed età>` dopo il riepilogo delle stagioni, separata da una riga vuota, omessa senza data o con soli speciali
- [x] 3.2 Nella scheda della stagione (`seasonDetails`) aggiungere `Eyy caricato <data ed età>.` dopo la copertura, prima della domanda sul nuovo episodio, sia con sia senza episodi mancanti
- [x] 3.3 Test in `tests/series-card-present.test.ts` (e nei test di flusso interessati) per gli scenari della scheda della serie e della stagione, con orologio fissato
- [x] 3.4 Verificare che i test del messaggio amministrativo e dei film riflettano i nuovi testi

## 4. Verifica

- [x] 4.1 Eseguire `npm run check` e correggere eventuali errori
- [x] 4.2 `openspec validate show-latest-episode-upload` senza errori
