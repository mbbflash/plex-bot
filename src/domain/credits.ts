export interface CreditedService {
  name: string;
  /** Assente per ciò che compare solo nell'immagine. */
  url?: string;
  /** L'etichetta accanto al nome nell'immagine. */
  role: string;
}

export const tmdbCredit: CreditedService = {
  name: 'TMDB',
  url: 'https://www.themoviedb.org',
  role: 'Stagioni uscite',
};

/** Testo scritto da TMDB nelle condizioni d'uso, al paragrafo 3; va riportato così com'è. */
export const tmdbNotice =
  'This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.';

/** L'unico elenco dei servizi, per il testo e per l'immagine; solo ciò che si usa davvero. */
export const creditedServices = (uses: {
  plex: boolean;
  cloudflare: boolean;
}): CreditedService[] => [
  ...(uses.plex ? [{ name: 'Plex', url: 'https://www.plex.tv', role: 'Libreria' }] : []),
  { name: 'IMDb', url: 'https://www.imdb.com', role: 'Film e serie TV' },
  { name: 'Telegram', role: 'Chat' },
  { name: 'grammY', url: 'https://grammy.dev', role: 'Motore del bot' },
  ...(uses.cloudflare
    ? [{ name: 'Cloudflare', url: 'https://www.cloudflare.com', role: 'Sempre acceso con' }]
    : []),
  { name: 'Claude Code', url: 'https://claude.com/claude-code', role: 'Aiuto al codice' },
];
