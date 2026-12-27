import type { MessageEntity } from 'grammy/types';
import { newsCounts, newsTotal, type RecapItem, type RecapNews } from './recap-news';
import { monthNames, monthNumber, romeDate } from './rome-date';

/** Margini sotto i limiti di Telegram, 1024 e 4096: in staging il canale aggiunge una riga. */
const CAPTION_LIMIT = 960;
const TEXT_LIMIT = 3_900;
const TITLE_LIMIT = 150;
/** Fino a qui un elenco si legge aperto; oltre si apre con un tocco. */
const OPEN_ITEMS = 15;

export interface RecapMessage {
  text: string;
  entities: MessageEntity[];
  /** Presente solo nel primo: il mese della copertina, 0 per quella senza mese. */
  cover?: number;
}

export interface RecapWords {
  greeting: string;
  closing: string;
}

/** Le entità evitano che un titolo venga letto come formattazione. */
class StyledText {
  text = '';
  readonly entities: MessageEntity[] = [];

  add(text: string, type?: 'bold' | 'expandable_blockquote'): this {
    if (type) {
      this.entities.push({ type, offset: this.text.length, length: text.length });
    }
    this.text += text;
    return this;
  }
}

const joined = (items: string[]): string =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} e ${items.at(-1)}` : (items[0] ?? '');

const counted = (count: number, one: string, many: string) =>
  count ? [`${count} ${count === 1 ? one : many}`] : [];

export const newsSummary = (news: RecapNews): string => {
  const { film, series, anime, seasons } = newsCounts(news);
  return joined([
    ...counted(film, 'film', 'film'),
    ...counted(series, 'serie TV', 'serie TV'),
    ...counted(anime, 'titolo tra anime e cartoni', 'titoli tra anime e cartoni'),
    ...counted(seasons, 'nuova stagione', 'nuove stagioni'),
  ]);
};

const arrived = (news: RecapNews): string => {
  const { film, anime } = newsCounts(news);
  if (newsTotal(news) === 1) {
    return film + anime ? 'è arrivato' : 'è arrivata';
  }
  return film + anime ? 'sono arrivati' : 'sono arrivate';
};

/** «dal 28 gennaio 2026», «dall’8 marzo 2026». */
export const fromDate = (time: number): string => {
  const { day, month, year } = romeDate(time);
  const article = day === 8 || day === 11 ? 'dall’' : 'dal ';
  return `${article}${day === 1 ? '1º' : day} ${monthNames[month - 1]} ${year}`;
};

/** Il mese appena finito, se il recap copre quello e nient'altro. */
const wholeMonth = (from: number, now: number): number | undefined => {
  const start = romeDate(from);
  const end = romeDate(now);
  // Un recap uscito tardi, perché Plex era spento, apre comunque un mese intero.
  return monthNumber(end) - monthNumber(start) === 1 && start.day <= 3 && end.day <= 3
    ? start.month
    : undefined;
};

const period = (from: number, now: number): string => {
  const month = wholeMonth(from, now);
  if (month) {
    const name = monthNames[month - 1];
    return `${/^[ao]/.test(name) ? 'Ad' : 'A'} ${name}`;
  }
  return `D${fromDate(from).slice(1)} a oggi`;
};

const line = ({ title, year, seasons }: RecapItem): string => {
  // Un a capo nel nome di un file romperebbe l'elenco.
  const clean = title.replace(/\s+/g, ' ').trim();
  const name = clean.length > TITLE_LIMIT ? `${clean.slice(0, TITLE_LIMIT)}…` : clean;
  if (seasons) {
    return `• ${name}, ${seasons.length === 1 ? 'stagione' : 'stagioni'} ${joined(seasons.map(String))}`;
  }
  return `• ${name}${year ? ` (${year})` : ''}`;
};

const sections = (news: RecapNews) =>
  [
    { heading: '🎬 FILM', lines: news.film.map(line) },
    { heading: '📺 SERIE TV', lines: news.series.map(line) },
    { heading: '🆕 NUOVE STAGIONI', lines: news.seasons.map(line) },
    { heading: '✨ ANIME E CARTONI', lines: news.anime.map(line) },
  ].filter(({ lines }) => lines.length);

const splitIcon = (heading: string): [string, string] => {
  const space = heading.indexOf(' ') + 1;
  return [heading.slice(0, space), heading.slice(space)];
};

/** Un elenco lungo diventa più blocchi, sempre tra un titolo e l'altro. */
const blocks = (news: RecapNews) =>
  sections(news).flatMap(({ heading, lines }) => {
    const folded = lines.length > OPEN_ITEMS;
    const chunks: string[] = [];
    for (const item of lines) {
      const last = chunks.at(-1);
      if (last !== undefined && last.length + item.length < TEXT_LIMIT - 200) {
        chunks[chunks.length - 1] = `${last}\n${item}`;
      } else {
        chunks.push(item);
      }
    }
    return chunks.map((content, index) => ({
      heading: index ? `${heading}, continua` : heading,
      content,
      folded,
    }));
  });

const addBlock = (
  body: StyledText,
  { heading, content, folded }: ReturnType<typeof blocks>[number]
) => {
  const [icon, name] = splitIcon(heading);
  return body
    .add(`${body.text ? '\n\n' : ''}${icon}`)
    .add(name, 'bold')
    .add('\n')
    .add(content, folded ? 'expandable_blockquote' : undefined);
};

const listMessages = (news: RecapNews, closing: string): RecapMessage[] => {
  const messages = [new StyledText()];
  const all = blocks(news);
  messages[0].add('Elenco completo', 'bold');
  if (all.some(({ folded }) => folded)) {
    messages[0].add('\nToccate un riquadro per aprirlo.');
  }
  for (const block of all) {
    if (messages.at(-1)!.text.length + block.content.length + 60 > TEXT_LIMIT) {
      messages.push(new StyledText());
    }
    addBlock(messages.at(-1)!, block);
  }
  messages.at(-1)!.add(`\n\n${closing}`);
  return messages.map(({ text, entities }) => ({ text, entities }));
};

/** Una sola didascalia finché ci sta; altrimenti l'elenco segue in messaggi a parte. */
export const recapMessages = (
  news: RecapNews,
  words: RecapWords,
  { from, now }: { from: number; now: number }
): RecapMessage[] => {
  const cover = wholeMonth(from, now) ?? 0;
  const opening = () =>
    new StyledText()
      .add(`${words.greeting}\n${period(from, now)} ${arrived(news)} `)
      .add(newsSummary(news), 'bold')
      .add('.');
  const all = blocks(news);
  if (!all.some(({ folded }) => folded)) {
    const whole = opening();
    all.forEach((block) => addBlock(whole, block));
    whole.add(`\n\n${words.closing}`);
    if (whole.text.length <= CAPTION_LIMIT) {
      return [{ text: whole.text, entities: whole.entities, cover }];
    }
  }
  const intro = opening().add('\n\nL’elenco completo è qui sotto 👇');
  return [
    { text: intro.text, entities: intro.entities, cover },
    ...listMessages(news, words.closing),
  ];
};
