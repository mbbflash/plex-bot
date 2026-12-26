import type { MessageEntity } from 'grammy/types';
import { formatItalianImdbUrl } from './imdb-identity';
import type { MonthNews, RadarFilm, RadarSeries, SeriesNews, WeekNews } from './radar';
import { monthNames } from './rome-date';

const TITLE_LIMIT = 80;
const NAME_LIMIT = 30;
const weekDays = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];

export interface RadarMessage {
  text: string;
  entities: MessageEntity[];
}

/** Titoli scritti da altri: diventano testo e link con le entità, mai formattazione. */
class LinkedText {
  text = '';
  readonly entities: MessageEntity[] = [];

  add(text: string): this {
    this.text += text;
    return this;
  }

  bold(text: string): this {
    this.entities.push({ type: 'bold', offset: this.text.length, length: text.length });
    return this.add(text);
  }

  link(text: string, url: string): this {
    this.entities.push({ type: 'text_link', offset: this.text.length, length: text.length, url });
    return this.add(text);
  }
}

const short = (text: string, limit: number): string => {
  const clean = text.replace(/\s+/g, ' ').trim();
  // Per simboli e non per unità: un'emoji tagliata a metà farebbe rifiutare il messaggio.
  const symbols = [...clean];
  return symbols.length > limit ? `${symbols.slice(0, limit).join('')}…` : clean;
};

const page = ({ imdb, tmdb }: RadarSeries | RadarFilm, type: 'tv' | 'movie') =>
  imdb ? formatItalianImdbUrl(imdb) : `https://www.themoviedb.org/${type}/${tmdb}?language=it-IT`;

const vote = (value: number) => (value > 0 ? [value.toFixed(1).replace('.', ',')] : []);

const named = ({ title, year }: RadarSeries | RadarFilm) =>
  `${short(title, TITLE_LIMIT)}${year ? ` (${year})` : ''}`;

const platform = ({ network, italian, major }: RadarSeries): string[] => {
  const origin = network && short(network, NAME_LIMIT);
  if (major || !italian || !origin || origin === italian) {
    return [origin ?? italian].filter((name) => name !== undefined);
  }
  return [`${origin}, in Italia ${italian}`];
};

const dayMonth = (date: string) =>
  `${Number(date.slice(8))} ${monthNames[Number(date.slice(5, 7)) - 1]}`;

const weekDay = (date: string) => weekDays[new Date(date).getUTCDay()];

const when = ({ date, season, episode }: SeriesNews['episode'], far: boolean): string => {
  const day = far ? dayMonth(date) : Number(date.slice(8));
  return `${weekDay(date)} ${day}, stagione ${season}${episode > 1 ? ` episodio ${episode}` : ''}`;
};

const anyWanted = (items: SeriesNews[]) => items.some(({ wanted }) => wanted);

/** Telegram accetta 4.096 caratteri: oltre questa misura non si aggiungono altre serie. */
const MESSAGE_ROOM = 3_600;

export const weekMessage = (news: WeekNews): RadarMessage => {
  const { from, to } = news;
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  const period = `${sameMonth ? Number(from.slice(8)) : dayMonth(from)} - ${dayMonth(to)}`;
  const message = new LinkedText().add('📅 ').bold(`Serie in uscita, ${period}`);
  const section = (icon: string, heading: string, items: SeriesNews[], far = false) => {
    if (!items.length) {
      return;
    }
    if (message.text.length > MESSAGE_ROOM) {
      return;
    }
    message.add(`\n\n${icon} `).bold(heading);
    for (const { series, episode, wanted } of items) {
      if (message.text.length > MESSAGE_ROOM) {
        return;
      }
      const known = heading.includes('Plex') ? [] : vote(series.vote);
      const details = [
        when(episode, far),
        ...platform(series),
        ...known,
        ...(wanted ? ['chiesta dagli utenti'] : []),
      ];
      message
        .add('\n')
        .link(short(series.title, TITLE_LIMIT), page(series, 'tv'))
        .add(`\n${details.join(' · ')}`);
    }
  };
  section(
    '⭐',
    anyWanted(news.mine) ? 'Su Plex o chieste dagli utenti' : 'Le hai già su Plex',
    news.mine
  );
  section('🆕', 'Serie nuove', news.fresh);
  section('🔁', 'Nuove stagioni', news.seasons);
  section('▶️', 'Nuove puntate delle più seguite', news.episodes);
  section(
    '🔜',
    anyWanted(news.soon)
      ? 'Tra poco, su Plex o chieste dagli utenti'
      : 'Tra poco, e le hai già su Plex',
    news.soon,
    true
  );
  if (!message.entities.some(({ type }) => type === 'text_link')) {
    message.add('\n\nQuesta settimana non c’è niente da segnalare.');
  }
  return message.add('\n\nDate del paese d’origine. Dati TMDB e JustWatch.');
};

/** L'ordine dei numeri è lo stesso dei pulsanti "Non mi interessa". */
export const monthMessage = ({ series, films, cinema }: MonthNews): RadarMessage => {
  const message = new LinkedText().add('🔥 ').bold('I più seguiti che non hai su Plex');
  let number = 0;
  const section = (heading: [string, string], lines: [RadarSeries | RadarFilm, string[]][]) => {
    if (!lines.length) {
      return;
    }
    message.add(`\n\n${heading[0]} `).bold(heading[1]);
    for (const [item, details] of lines) {
      number += 1;
      message
        .add(`\n${number}. `)
        .link(named(item), page(item, 'votes' in item ? 'tv' : 'movie'))
        .add(`\n${details.join(' · ')}`);
    }
  };
  section(
    ['📺', 'Serie'],
    series.map((item) => [item, [...platform(item), ...vote(item.vote)]])
  );
  section(
    ['🎬', 'Film già usciti in digitale'],
    films.map((item) => [item, [item.italian ?? '', ...vote(item.vote)]])
  );
  if (cinema.length) {
    message.add('\n\n🍿 ').bold('Per ora solo al cinema');
    message.add(`\n${cinema.map(({ title }) => short(title, TITLE_LIMIT)).join(', ')}`);
  }
  if (!number) {
    message.add('\n\nNon ho trovato titoli nuovi da segnalare.');
  }
  return message.add('\n\nTendenze della settimana, voto da 7 in su. Dati TMDB e JustWatch.');
};
