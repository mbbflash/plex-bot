# Viewing statistics

`/statistiche`, in the admin channel, shows how Plex is used: hours, most watched films and series,
who watches the most, busiest day and hours. In staging, where the channel can be shared, write
`/statistiche@name_of_the_bot`. It needs Plex to be configured and exists only on Cloudflare.

## Who can see it

The command and its buttons work only in the admin channel, and only administrators can press the
buttons. **Everyone who can read that channel sees the names and how much each person watches.** Keep
the channel to the people who run the server, and tell the users of the server that these statistics
exist.

## Where the numbers come from

- The playback history of Plex, read with the server owner's token. It says who finished a title and
  when. It does not say for how long, so hours are an estimate: each finished title counts for its
  full duration, a series episode for the usual duration of that series, a deleted title for the
  average. A title left halfway is not in the history. How much must be watched for a title to count
  as finished is a setting of the server.
- Plex sometimes leaves the title out of a film play. The play still counts, and the title comes from
  the library; if the film is no longer there, it stays out of the rankings only.
- Titles are ranked by how many people finished them, then by number of plays.
- The time of a play is the one Plex records, close to the end of the title.
- Only the film and series libraries of the bot count. Plays of deleted titles count when Plex no
  longer says which library they came from.
- "Mai visti da nessuno" compares the films added more than six months ago with the whole history of
  the server. If the history was erased, or starts later than the library, some of them may have been
  watched. A replaced file is recognized by title and release date.
- "Chiesti e mai guardati" lists titles asked through the bot, on Plex for more than a month, that
  nobody finished. The bot does not know which Plex account belongs to which Telegram user, so it
  cannot say whether the person who asked has watched them.
- "Serie lasciate a metà" are those with unseen episodes and no plays for two months, counting
  everyone together.
- "Fermi da più di 3 mesi" names those who watched something in the last year. The other accounts known
  to the server are only counted, because they can include people who no longer have access.
- How many people watch together, and how often the computer converts the video, are not in the
  history. The bot looks every five minutes, together with the check that Plex is online, and counts
  from the day it was first deployed.

## What the bot keeps

- One summary, with names and totals, replaced every night and deleted if Plex cannot be read for
  30 days. The detailed history stays in Plex.
- The titles seen at least once by anyone and the date of the last play of each series, without
  people. They avoid reading the whole history every night.
- One row for each day with the peak and the converted share, for a year, without people.

These tables, `bot_viewing` and `bot_plex_load`, are not part of the nightly backup. The Google Sheets
report shows only totals and the most watched titles, never who watched what. If they are lost the bot reads Plex again. Cloudflare keeps its own copies of the
database for 30 days. Messages already sent stay in the channel until someone deletes them.

## How it runs

After 2:00 UTC the first thirty-minute round schedules the `statistics` job, which has its own
execution and so its own 50 external calls. The first time it reads the whole history, up to 30,000
plays for each execution, and then prepares the summary in another one. Every night it reads the new
plays, the last year (up to 20,000 plays, the most recent) and the libraries. If Plex is off it tries
again every thirty minutes and the previous summary stays available, with its date.
