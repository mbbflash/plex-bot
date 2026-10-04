import { registerTelegramCommands, telegramCommands } from '../src/bot/commands';

it('registers the complete Telegram command menu', async () => {
  const setMyCommands = jest.fn().mockResolvedValue(true);

  await registerTelegramCommands({ api: { setMyCommands } });

  expect(setMyCommands).toHaveBeenCalledWith(telegramCommands);
  expect(telegramCommands).toEqual([
    { command: 'start', description: 'Crea una nuova richiesta per Plex.' },
    { command: 'richieste', description: 'Elenca le tue richieste e il loro stato.' },
    { command: 'matflixstatus', description: 'Verifica se Matflix è raggiungibile.' },
    { command: 'about', description: 'Mostra versione e data di rilascio del bot.' },
  ]);
});
