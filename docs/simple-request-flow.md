# Request flow

A person writes a title in the private chat and answers one question at a time. Buttons left in a
chat by the previous versions of the bot no longer do anything on their own; they answer that they
have expired and open the start screen, so nobody is left without a reply.

Most people who use the bot are not used to bots, so three rules hold for every screen:

- one question, with at most two answers wherever a choice is needed;
- every path ends with a new message that says what happened and "Hai finito", with the single
  button "🏠 Torna all'inizio";
- only the last screen has buttons.

## Behaviour

1. `/start` asks "Che cosa cerchi?" with Film, Serie TV / Anime and "Richieste e aiuto".
2. The title is asked with a forced reply, which cannot have buttons. The kind is not stored: it is
   recognised from the last paragraph of the question being answered, so the texts in `questions`
   must all differ. Whoever writes a title without choosing gets the most likely one at once.
3. One title is proposed with "È questo?". "No" replaces it with the next one in the same message.
   After the last one the bot asks for a more precise title. After two titles in a row that cannot be
   found it sends the person to whoever runs the bot.
4. "Sì" checks Plex and is also the request, as the card says. The result is a new message:
   "✅ C'è già!", "⏳ È in arrivo" if it was asked before, or "✅ Fatto!". If Plex does not answer the
   request is made anyway and the admin card says that nobody could check.

A series that is on Plex has at most one more question:

- a released season is missing: "La chiedo a Matteo?". Several seasons are one request, one row and one
  admin message, with the seasons in `log_kind`;
- otherwise episodes are missing: the same question for those episodes;
- nobody knows what is out: "Ti basta così?". "No, manca qualcosa" shows the two best guesses and, if
  there are others, the list of seasons;
- nothing is missing: the path ends. Only here, and only while the series goes on, there is a second
  button for notices about new episodes.

"Richieste e aiuto" holds everything else: own requests, cancelling with a confirmation, notices to
turn off, a title with a problem and the state of Plex. Only "Altro" and problems with a series ask
for a detail; the report is saved before asking, so nothing is lost if nobody answers.

Writing works as well as tapping: "sì" and "no" answer the open question, "indietro", "menu" or
"ricomincia" go back to the start, "aiuto" opens help. "Grazie" and "ok" get a short answer instead of a
search, or a reminder when a question is still open.

- When somebody confirms a film or a complete series that is on Plex, or picks a released season that is
  there, the admin channel gets one short silent notice. The same "Sì" also serves to check, so it says
  that the person was looking for the title, not that it was requested. It leaves after the answer to
  the person, once every 30 days for the same person and title and at most 20 a day for each person;
  `present_notices` remembers them for 30 days, outside Sheets and backups.
- Usernames are optional. Without one, `madeby` holds the name and the Telegram ID.
- Requests from here still ask for Italian audio, so the admin confirms them as before.
- The last person who cancels closes the row as `annullata` and the admin panel loses its buttons;
  other requesters are never affected.
- Newcomers are asked for their name, which is shown on the pending access card.
- Each person has generous limits on open and daily requests, follows, reports and the text added to
  a report. The bot explains them in the chat when they are reached.

## The open screen

`open_cards` keeps one row per chat with the last screen: its message, whether it has buttons, the
question that can be answered in writing and the title that was searched. It is only about the
conversation in progress, so it is neither shown in the Google Sheets report nor saved in backups; without it the bot
still works, but old buttons stay visible.

Every tap first goes through `claim`. A button of the open screen is accepted. For any other message the
bot removes its buttons first: if Telegram answers that there were none, the tap is the second of two
and is ignored. A button that is still visible, such as one in an old notice, always works. An update
that Telegram delivers again after a failure resumes, because the message is still the open screen.

## Messages about a title

The first line of a question about a title is the title and the second holds only kind and year, for
example "Film del 2021". Buttons read them from there, so a tap needs no extra catalogue call. Keep
this rule when adding questions. Older cards have a full stop after the year and go on in the same
line; they must keep working. Endings have only the button to the start, so they are free.

A film on Plex shows since when, from the date Plex gives to its oldest copy: "da 12 giorni" up to 30
days, then "da marzo 2024", counted on Italian days. A missing, future or impossible date is left
out. A series only tells the date of its last episode, and only when nothing is missing.

A proposal links to the Italian IMDb page and Telegram shows its preview above the text, with the
Italian title, rating and genre. Endings show it small, below, and so do the notices of
something that arrived; the preview is always the IMDb page, never the donation link. Telegram builds the preview, so it costs
no outgoing call; the bot cannot read it, and texts and `/richieste` keep the title of the
catalogue. If Telegram has no preview the message still arrives. A result without an IMDb ID cannot be
requested and has neither link nor preview.

## Titles

`TitleCatalog` has two sources. IMDb suggestions need no key and answer searches, choices and
film cards; titles are often in English. TMDB needs `TMDB_READ_ACCESS_TOKEN` together with
`TMDB_ATTRIBUTION_LOGO_URL` and, for who asks a title, is called only in two cases:

- IMDb finds nothing or does not answer;
- someone confirms a series, because IMDb does not say which seasons are out and whether more will
  come. Without TMDB the bot says that it does not know and asks "Ti basta così?".

The messages for administrators in [releases and trends](releases-and-trends.md) use it too.

An administrator of the log channel turns TMDB off and on with the button at the end of
`/credits`, in private. The choice is the `tmdb` row of `bot_control`, applies at once and
survives a release; without the row TMDB is on. While off the bot behaves as if it had no key, and
`/credits` drops the TMDB credit and changes its image. A card sent before the change keeps working.

The kind a person picks is a preference, not a filter, because IMDb already returns both in the same
answer. The best title of that kind comes first and the best of the other kind second; the other one
goes first when only it has exactly that title. When the whole text finds nothing the bot reads a year
at the end, then drops words such as "vorrei vedere" or "il film".

## Cost

A search costs one catalogue call and one or two Telegram messages, and does not read Plex. "No, un
altro" repeats the catalogue call and edits the card. "Sì" costs one Plex check and up to five Telegram
calls, and for a series two TMDB calls, kept in memory for 15 minutes. `tests/ask-film.test.ts` guards
these numbers, because each outgoing call uses CPU time on Cloudflare.

Code lives in `src/bot/ask/`: `screen.ts` sends and closes screens, `screens.ts` holds the ones used
everywhere, `texts.ts` the questions. The order of titles is in `src/domain/title-catalog.ts`, what a
series misses in `src/domain/series-plan.ts`.
