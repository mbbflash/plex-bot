# Simple request flow

With `SIMPLE_FLOW_ENABLED=true` a person writes a title in the private chat and asks
for it with one tap. Without the variable the previous film and series flows are
unchanged. Buttons of older messages keep working in both modes.

## Behaviour

- Any free text is a title search. One clear result opens its card; namesakes are
  offered as buttons. "Non è questo" repeats the same search without the rejected title.
- The first tap registers the request. "Annulla la richiesta" sits below, instead of a
  confirmation before. The last person who cancels closes the row as `annullata` and
  the admin panel loses its buttons; other requesters are never affected.
- A series card suggests what is really missing: a released season, then missing
  episodes, then notices for new episodes. A whole absent series is one row without a
  season, so the admin channel receives one message and the person one notice.
- Usernames are optional. Without one, `madeby` holds the name and the Telegram ID.
- Requests from here still ask for Italian audio, so the admin confirms them as before.
- Newcomers are asked for their name, which is shown on the pending access card.
- Each person has generous limits on open and daily requests, follows, reports and the text
  added to a report. The bot explains them in the chat when they are reached.

The first line of every message about a title is the title itself. Buttons read it from
there, so a tap needs no extra catalogue call. Keep this rule when adding messages.

That line links to the Italian IMDb page and Telegram shows its preview above the text, with the
Italian title, rating and genre. Telegram builds the preview, so it costs no outgoing call; the
bot cannot read it, and buttons and `/richieste` keep the title of the catalogue. If Telegram has no
preview the card still arrives and the title still opens the page. A result without an IMDb ID
cannot be requested and has neither link nor preview.

## Titles

`TitleCatalog` has two sources. IMDb suggestions need no key and answer searches, choices and
film cards; titles are often in English. TMDB needs `TMDB_READ_ACCESS_TOKEN` together with
`TMDB_ATTRIBUTION_LOGO_URL` and is called only in two cases:

- IMDb finds nothing or does not answer;
- someone opens a series, because IMDb does not say which seasons are out. Without TMDB the
  card says that it does not know whether something else is out.

IMDb results carry no votes, so with namesakes the bot always lets the person choose.

An administrator of the log channel turns TMDB off and on with the button at the end of
`/credits`, in private. The choice is the `tmdb` row of `bot_control`, applies at once and
survives a release; without the row TMDB is on. While off the bot behaves as if it had no key, and `/credits` drops the TMDB credit. Cards
sent before the change keep working: a result that only has a TMDB ID is found again on IMDb by
type and year.

## Cost

A search costs one catalogue call, one Plex check and one Telegram message. A series adds two
TMDB calls, kept in memory for 15 minutes. A film request costs four Telegram calls.
`tests/ask-film.test.ts` guards these numbers, because each outgoing call uses CPU time on
Cloudflare.

Code lives in `src/bot/ask/`, `src/domain/title-catalog.ts` and `src/domain/series-plan.ts`.
