# Identità delle richieste su Sheets

Prima della prossima release autorizzata aggiungere la colonna `request_id`,
senza rinominare o riordinare le altre intestazioni. Le nuove richieste usano
UUID distinti; quelle legacy restano leggibili. Non eseguire una migrazione
di produzione nel lavoro limitato a `develop`.

1. Esportare e conservare uno snapshot del foglio come array JSON di oggetti,
   in un file `.backup.json`; contiene dati personali e Git ignora solo quella estensione.
2. Eseguire `npx tsx scripts/backfill-request-ids.ts snapshot.backup.json` per il
   dry-run, privo di scritture e di accesso a credenziali. Il report mostra solo
   conteggi e numeri di riga, senza dati personali.
3. Risolvere ID duplicati/malformati e riferimenti admin ambigui indicati nel
   report; non scegliere automaticamente una delle righe in collisione.
4. Generare il piano con `npx tsx scripts/backfill-request-ids.ts
snapshot.backup.json planned.backup.json`. Un output esistente non viene sovrascritto. Sullo stesso
   snapshot ordinato gli ID sono deterministici e i valori preesistenti sono
   conservati; ripianificare il risultato produce gli stessi ID.
5. Durante una finestra senza mutazioni, verificare che il foglio corrisponda
   ancora allo snapshot. Applicare soltanto i valori della nuova colonna,
   preservando ID IMDb, stagioni, utenti, stati, date e riferimenti.
6. Riesportare e rieseguire il dry-run: nessuna collisione e nessun ID mancante.
   Le richieste aperte senza riferimento richiedono `/resend` dopo la release.

Il numero di riga serve solo a confrontare lo snapshot durante il backfill:
non è l'identità runtime. Non riordinare lo snapshot né applicare il piano a
un foglio modificato. Le callback nuove usano `rq:<UUID>:<azione>`; quelle
legacy funzionano solo sul messaggio corrente persistito. Conservare gli ID
anche in caso di rollback e usare una release compatibile con i nuovi pulsanti.
