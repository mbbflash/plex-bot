# Recap of what is new on Plex

The bot can write in a Telegram channel what has arrived on Plex. It reads the libraries, not the
requests, so titles added by hand are included. It never publishes on its own: administrators see a
preview in the admin channel and press "Pubblica nel canale".

## When

- On the first day of each month at 18:00 Italian time the bot counts what is new. If Plex or the
  bot is off at that moment, it tries again every thirty minutes.
- With 10 additions or more it prepares the preview. With fewer it waits for the next month, and
  after three months it shows what there is. With none it says nothing.
- `/recap` in the admin channel prepares a preview at any time. In staging, where the channel can be
  shared, write `/recap@name_of_the_bot`.
- The next recap starts from the last preview that was published or discarded. "Non ora" keeps the
  titles for later; "Non annunciare mai questi titoli" removes them from every recap.

## What counts as new

- A title is new when none of its identifiers (IMDb or Plex) has been seen before. Its date only
  orders the list, so a replaced file, a library read again or a disk connected again changes nothing.
- A new series appears with its title. For a known series only the new seasons appear. Single
  episodes and specials are left out.
- Copies of the same title in two libraries count once.
- The section "Anime e cartoni" takes the films and series of the libraries named in
  `RECAP_ANIME_LIBRARIES`, separated by commas. Capitals, spaces and punctuation do not matter. When a
  name matches no library, or a library the bot does not read, the preview says so. Without the value,
  the section takes the libraries with the word "Anime" in their name.
- Titles are those shown by Plex, so the language is the one chosen for the library. Files that Plex
  did not recognize are left out.
- With more than 60 additions the preview asks to check them; with more than 400 it lists nothing and
  only offers to start again from what is there now.

If a library is matched again with different titles, those become new. The preview is the place to
notice it.

## Turning it on

1. Make the bot an administrator of the channel, with permission to post messages.
2. Set `RECAP_CHANNEL_ID`. The other `RECAP_` values are optional and explained in the example file.
   Set `RECAP_SINCE` to the day of the last list written by hand, to include what came after it.
3. Deploy. The command stops if the bot is not an administrator of the channel.

Within thirty minutes the bot remembers what is already on Plex. From then on `/recap` works.

Outside production the only accepted channel is the admin one. The deployment refuses any other, and
so does the bot itself. The recap does not exist when the bot runs on a computer.

To turn it off, empty the value and remove the one already uploaded with
`npx wrangler secret delete RECAP_CHANNEL_ID --name NAME_OF_THE_WORKER`.

## How it works

`src/bot/recap/recap.ts` runs in its own execution of the Durable Object, about 20 calls to Plex for
3,000 titles. The state is in the `bot_recap` table: identifiers already seen, month already checked
and the pending preview. Each message is marked before it is sent, so an interruption never leads to
a silent second copy: the bot asks a person to look at the channel.

The start date is also in the `recap` row of `bot_control`, which is part of the backups. After an
import into an empty database, titles added before that date are known again. Restoring a moment
before a recap makes its titles new again; discard them from the next preview.

The covers are drawn during the deployment, one for each month and one without, and published as
static files of the Worker. If Telegram cannot fetch one, the recap is a text.
