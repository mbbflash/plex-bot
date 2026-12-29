# Releases and trends

Two messages for the people who run the bot, sent only to the admin channel. They give information
and links; the bot does not request or add anything by itself.

| Message                              | When                         | On demand   |
| ------------------------------------ | ---------------------------- | ----------- |
| Series coming out in the next 7 days | Sunday, 19:00 Italian time   | `/uscite`   |
| Popular titles missing from Plex     | the 15th, 19:00 Italian time | `/tendenze` |

In a channel shared by several bots write `/uscite@name_of_the_bot`. The answer takes a minute or
two. A missed message is sent later, within two days for the weekly one and seven for the monthly
one. They need Plex, TMDB and Cloudflare; there is nothing else to configure.

## What is chosen

The week starts the day after the message. Its sections, in order:

1. series that are on Plex, or that someone requested or follows;
2. new series, only from the main platforms;
3. new seasons of other series, with at least 50 votes on TMDB;
4. new episodes of the most followed series, with at least 100 votes and an average of 7;
5. series on Plex or requested that return within 30 days.

The monthly message has up to five series (100 votes) and five films (300 votes) with an average of at
least 7, taken from the TMDB trends of the week. Films must be available in Italy at home, on a
subscription or to rent; up to two that are only in cinemas are named apart.

Reality, talk shows, news, soap operas, documentaries and programmes for children are left out, unless
they are on Plex or requested. "Non mi interessa" hides a title from both messages; press it again to
undo while that list is the last one. Only administrators can use it.

## Limits of the data

- Dates are those of the country of origin. A series that airs in the evening in the United States is
  often available in Italy the next day.
- The Italian platform is known for a series, not for each season, and a later Italian release of a
  season is not known.
- Titles are matched with Plex by IMDb code. One that has no IMDb code on Plex can appear as missing;
  one that has none on TMDB is not proposed.

## How it runs

The `radar` alarm job works in small steps, each with its own 50 external calls: at most 40 series
matched, or 15 cards read, for each execution. The state is in the `bot_radar` table, which is not
written to Google Sheets. The Plex library is the one already read every thirty minutes, so Plex gets no
extra calls. The TMDB numbers of the series on Plex are kept for five months, because TMDB allows at
most six.

After an error the last step is repeated, three times in a row and then every thirty minutes; after
twelve attempts, or three for a command, the bot says that it gave up. When TMDB is turned off from
`/credits` both messages stop and the bot says so once.

TMDB data is free for non-commercial use, with attribution to TMDB and to JustWatch for the platforms;
both are named at the end of each message.

## New episodes of the series on Plex

"Cerca episodi nuovi", in `/aperte`, checks every series on Plex that is still running or that ended in
the last twelve months. One message shows the progress, then the seasons and episodes released after the
last one on Plex. Only administrators can start it, one check at a time; nothing runs by itself.

- Series that ended more than a year ago have their own list, behind "Serie finite incomplete" under the
  result; the same check prepares both.
- Specials and episodes missing before the last one on Plex are left out.
- A series whose last season on Plex does not match the ones of TMDB is ignored when Plex has at least as
  many episodes as were released; otherwise it is listed to be checked by hand.
- A series without a TMDB or IMDb code on Plex, or without episode data, is listed as not checked.
- An episode can be out in its country and not yet in Italian; the message says so.

The `new-episodes` alarm job reads the library, then ten series for each execution, with one TMDB call
each. Then Plex is asked for the episodes of each series, because its list of seasons does not say how
many they have. Two series with the same title are shown with their year. After three errors in a row
the message says whether Plex or TMDB does not answer. The state is in the `bot_new_episodes` table, not
written to Google Sheets; the last result is deleted after 150 days.

## Sequels and spin-offs missing from Plex

"Seguiti e spin-off", in `/aperte`, lists the sagas of which Plex has at least one title and lacks others
that are already out, films and series together. A number opens a saga; "Non mi interessa" hides a title or
the whole saga, also from later checks, and "Saghe nascoste" brings it back. Only administrators can use it;
nothing runs by itself and nothing is requested.

The links come from [Wikidata](https://www.wikidata.org), free and without a key: franchise and film series,
plus the previous, next and derived titles of a single one. Wikidata receives the IMDb codes of the library
and nothing else. TMDB is not used.

- Short films, advertising, fan films, lists such as "best films", the whole catalogues of some studios and titles
  with fewer than ten Wikimedia pages are left out.
- A title that Wikidata does not link, or without a date, does not appear. One without an IMDb code on Plex
  can appear as missing.
- Dates are the first known release, sometimes only the year; a film can still be only in cinemas.

The `sagas` alarm job does the whole check in one execution, with about sixteen external calls for three
thousand titles, one after the other, and at most three minutes. Wikidata limits the computing time of each
address, so after an error the check is repeated a minute later, up to three times. The state is in the
`bot_sagas` table, not written to Google Sheets nor included in the backup file.

## Films of an actor or a director

`/cerca` followed by a name, in the admin channel, lists the films directed, played or voiced by that person,
first those on Plex and then those already out that are missing. A surname alone or a small mistake is
enough; when several people match, a number chooses one. "Solo quelli che mancano" hides what is on Plex.
Titles open their IMDb page and nothing is requested.

People and films come from Wikidata, which receives only the name typed. Short films, TV specials and
miniseries, and documentaries where the person only appears, are left out; a cast that Wikidata does not
have in full loses some titles, and the message says so. The comparison uses the last reading of the library,
by IMDb code. Nothing is stored; a filmography stays in memory for 15 minutes. After an error the search is
repeated once, then the message says that Wikidata does not answer.
