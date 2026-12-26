# Simple request flow

With `SIMPLE_FLOW_ENABLED=true` a person picks film or series, writes a title in the private chat
and asks for it with one tap. Without the variable the previous film and series flows are
unchanged. Buttons of older messages keep working in both modes.

## Behaviour

- The person picks "Film" or "Serie TV / Anime" and then writes the title. Whoever writes the title
  first is only asked for the kind; the title is read from the message the question replies to.
- One title of that kind is proposed at a time, the most likely first: titles equal to the text, then
  the order of the catalogue. "Non è questo" moves to the next one. When there are no more the bot
  asks for a more precise title and the last card stays usable.
- The kind is never stored. It is recognised from the question being answered, so the texts in
  `questions` must stay different for films and series. A forced reply hides the fixed buttons on
  some apps and cannot have buttons of its own, so the message just above it offers the other kind and
  "Ricomincia"; the "Cerco il titolo…" message brings the fixed buttons back.
- Every card ends with the same row: "🏠 Ricomincia" always last and, on its left, "⬅️ Indietro" when
  there is a previous step or "Non è questo" on a proposed title. `showCard` adds it, so a new card
  has it too. Only the choice between film and series has none, because it is the starting point.
- "Ricomincia" sends the first choice again and never touches requests, follows or reports. Writing
  "ricomincia", "indietro" or "menu" does the same.
- When a title is not found, the button for the other kind searches the same title at once.
- The first tap registers the request. "Annulla la richiesta" sits below, instead of a
  confirmation before. The last person who cancels closes the row as `annullata` and
  the admin panel loses its buttons; other requesters are never affected.
- A series card suggests what is really missing: a released season, then missing
  episodes, then notices for new episodes. A whole absent series is one row without a
  season, so the admin channel receives one message and the person one notice.
- When nobody knows what is out, the card says so and offers new episodes of the latest season, the
  next season and any gap seen on Plex. The season list goes on with "Altre stagioni".
- Usernames are optional. Without one, `madeby` holds the name and the Telegram ID.
- Requests from here still ask for Italian audio, so the admin confirms them as before.
- Newcomers are asked for their name, which is shown on the pending access card.
- Each person has generous limits on open and daily requests, follows, reports and the text
  added to a report. The bot explains them in the chat when they are reached.

The first line of every message about a title is the title itself. Buttons read it from
there, so a tap needs no extra catalogue call. Keep this rule when adding messages.

On a card the second line holds only kind and year, for example "Film del 2021", then an empty line
and the rest. The year is read from there too. Older cards have a full stop after the year and go on
in the same line; they must keep working.

A film on Plex shows since when, from the date Plex gives to its oldest copy: "da 12 giorni" up to 30
days, then "da marzo 2024", counted on Italian days. A missing, future or impossible date is left
out. A series only tells the date of its last episode, and only when nothing is missing.

That line links to the Italian IMDb page and Telegram shows its preview above the text, with the
Italian title, rating and genre. The main cards also have a "Scheda su IMDb" button that opens the
same page. Telegram builds the preview, so it costs no outgoing call; the
bot cannot read it, and buttons and `/richieste` keep the title of the catalogue. If Telegram has no
preview the card still arrives and the title still opens the page. A result without an IMDb ID
cannot be requested and has neither link nor preview.

## Titles

`TitleCatalog` has two sources. IMDb suggestions need no key and answer searches, choices and
film cards; titles are often in English. TMDB needs `TMDB_READ_ACCESS_TOKEN` together with
`TMDB_ATTRIBUTION_LOGO_URL` and is called only in two cases:

- IMDb finds nothing of the chosen kind or does not answer;
- someone opens a series, because IMDb does not say which seasons are out. Without TMDB the
  card says that it does not know whether something else is out.

An administrator of the log channel turns TMDB off and on with the button at the end of
`/credits`, in private. The choice is the `tmdb` row of `bot_control`, applies at once and
survives a release; without the row TMDB is on. While off the bot behaves as if it had no key, and
`/credits` drops the TMDB credit and changes its image. A card sent before the change keeps working.

## Cost

A search costs one catalogue call, one Plex check and four Telegram messages: chosen kind,
question, notice and card. "Non è questo" repeats the catalogue call, checks Plex and edits the card. A series adds two
TMDB calls, kept in memory for 15 minutes. A film request costs four Telegram calls.
`tests/ask-film.test.ts` guards these numbers, because each outgoing call uses CPU time on
Cloudflare.

Code lives in `src/bot/ask/`, `src/domain/title-catalog.ts` and `src/domain/series-plan.ts`.
