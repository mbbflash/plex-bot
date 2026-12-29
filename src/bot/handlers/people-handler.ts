import type { CallbackQuery, Message } from 'grammy/types';
import { romeDay } from '../../domain/calendar-day';
import { singleLine } from '../../domain/user-text';
import { isAdminChatMessage, isBotAdministrator, isForAnotherBot } from '../admin-access';
import { bold, type Piece } from '../ask/rich';
import {
  acknowledgeCallback,
  logCallbackFailure,
  rejectNonAdministrator,
} from '../callback-feedback';
import { ChannelList } from '../channel-list';
import { peopleScreen, personScreen, type PersonView } from '../people-view';
import type { HandlerDependencies } from '../types';

const example = 'per esempio /cerca Tom Hanks.';
const noPlex = 'Plex non risponde. Riprova quando è di nuovo acceso.';
const noWikidata = 'Wikidata non risponde. Riprova tra un minuto.';

type Screen = Pick<ReturnType<typeof personScreen>, 'pieces' | 'keyboard'>;
type Active = HandlerDependencies & Required<Pick<HandlerDependencies, 'people'>>;

const personFilms = async (
  { people }: Active,
  library: ReadonlyMap<string, unknown>,
  view: PersonView
): Promise<Screen> => personScreen(await people.films(view.person), library, romeDay(), view);

const result = async (
  deps: Active,
  library: ReadonlyMap<string, unknown>,
  name: string
): Promise<Screen> => {
  const people = await deps.people.search(name);
  if (!people.length) {
    return {
      pieces: [
        '🎭 ',
        bold(`Non trovo «${name}»`),
        `\n\nControlla come è scritto e riprova, ${example}`,
      ],
      keyboard: [],
    };
  }
  const same = people.filter((person) => person.name.toLowerCase() === name.toLowerCase());
  const [only, another] = same.length ? same : people;
  return another
    ? peopleScreen(people)
    : personFilms(deps, library, { person: only.id, missing: false, page: 0 });
};

/** `/cerca` e un nome, nel canale di chi gestisce: i film di un attore o di un regista. */
export const handlePeopleCommand = async (
  message: Message,
  deps: HandlerDependencies
): Promise<boolean> => {
  const match = message.text?.match(/^\/cerca(?:@(\w+))?(?:\s+(.*))?$/is);
  if (!match) {
    return false;
  }
  if (!(await isAdminChatMessage(message, deps)) || (await isForAnotherBot(deps.api, match[1]))) {
    return true;
  }
  const list = new ChannelList(deps.api, deps.logChannel);
  const name = singleLine(match[2] ?? '', 60);
  const { people } = deps;
  const library = deps.films?.();
  if (!name) {
    await list.send([`Scrivi anche il nome di un attore o di un regista, ${example}`]);
  } else if (!people) {
    await list.send(['Questa ricerca ha bisogno di Plex.']);
  } else if (!library?.size) {
    await list.send([noPlex]);
  } else {
    const sent = await list.send(['🎭 ', bold('Cerco i film…')]);
    let screen: { pieces: Piece[]; keyboard?: Screen['keyboard'] };
    try {
      screen = await result({ ...deps, people }, library, name);
    } catch (error) {
      logCallbackFailure('people', error);
      screen = { pieces: ['⚠️ ', noWikidata] };
    }
    await list.edit(sent, screen.pieces, screen.keyboard);
  }
  return true;
};

/** La persona scelta, le pagine e "Solo quelli che mancano". */
export const handlePeopleCallback = async (
  query: CallbackQuery,
  deps: HandlerDependencies
): Promise<boolean> => {
  const [, person, filter, page] = query.data?.match(/^fp:(Q\d{1,12}):([am]):(\d{1,3})$/) ?? [];
  if (!person || !query.message) {
    return false;
  }
  const { api, logChannel, people } = deps;
  const { chat, message_id: message } = query.message;
  if (String(chat.id) !== logChannel || !(await isBotAdministrator(query.from, deps))) {
    await rejectNonAdministrator(api, query.id);
    return true;
  }
  const library = deps.films?.();
  if (!people || !library?.size) {
    await acknowledgeCallback(api, query.id, noPlex);
    return true;
  }
  let screen: Screen;
  try {
    const view = { person, missing: filter === 'm', page: Number(page) };
    screen = await personFilms({ ...deps, people }, library, view);
  } catch (error) {
    logCallbackFailure('people', error);
    await acknowledgeCallback(api, query.id, noWikidata);
    return true;
  }
  await new ChannelList(api, logChannel).edit(message, screen.pieces, screen.keyboard);
  await acknowledgeCallback(api, query.id);
  return true;
};
