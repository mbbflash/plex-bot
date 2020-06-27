module.exports.start = 
`Preparando la richiesta per Plex\\.

Esempio richiesta di *film*:
\`\`\`
/film Pirati dei Caraibi
\`\`\`
Esempio richiesta di *serie*:
\`\`\`
/serie Game of Thrones
\`\`\`
Puoi procedere con la tua richiesta\\.`

module.exports.searchFail = 
`Spiacente, non riesco a trovare risultati con questo titolo\.`

module.exports.success = 
'La tua richiesta è stata inoltrata 👍🏻\nVerrai avvisato quando sarà disponibile su Plex.'

module.exports.denied = (id) =>
`Purtroppo non è stato possibile trovare ciò che hai chiesto\\. 😔
[La tua richiesta](${id.replace('.', '\\.')}) è ancora in coda, ma probabilmente non verrà aggiunta a Plex in tempi brevi\\.

Per garantire la miglior qualità possibile dei contenuti, *i film e le serie sono solitamente disponibili quando escono le versioni DVD\\/Blu\\-ray \\(italiane\\)*\\.

Per maggiori informazioni contatta [Matteo](example\\.invalid/contatto)\\.

❌`

module.exports.complete = (id) =>
`La tua [richiesta](${id.replace('.', '\\.')}) è stata *completata*, puoi goderti i nuovi contenuti su Plex a partire da ora\\. 🎉

▶ _Buona Visione_`

module.exports.missingName = 
`Un momento, *non hai ancora impostato il tuo username* su telegram\\!

Prima di inoltrare la tua richiesta devi impostare un username\\.
Puoi farlo quando vuoi dalle impostazioni di telegram, poi torna qui e conferma la richiesta\\.

Per maggiori informazioni: [Cosa sono gli username e come ne ottengo uno?](https://telegram.org/faq/it#d-cosa-sono-gli-username-come-ne-ottengo-uno)`

module.exports.keyBoard = {
  log: {
    reply_markup: {
      inline_keyboard: [[
        { text: 'AGGIUNTO', callback_data: 'OK' },
        { text: 'NON SI TROVA', callback_data: 'NO' }
      ]]
    }
  }
}
