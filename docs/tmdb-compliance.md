# TMDB compliance

This project uses TMDB only to enrich request history with localized titles,
years, and content types. It does not persist TMDB images.

## Attribution

The `/crediti` command credits IMDb, Plex, and TMDB. Its TMDB section provides:

- the approved TMDB `blue_short` logo;
- a link to `https://www.themoviedb.org`;
- the required notice: “This product uses TMDB and the TMDB APIs but is not
  endorsed, certified, or otherwise approved by TMDB.”

The logo source and handling rules are recorded in `assets/tmdb/README.md`. The
tracked SVG preserves the official content byte-for-byte and adds only the
repository's standard final line feed. The official content SHA-256 is
`8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c`;
the tracked-file SHA-256 including that final line feed is
`6d8a6bcec835649ece77876b6cef964d2b2939d988dbfc798c7842d6a6b5da64`.

## Retention

The API Terms of Use checked on 2026-07-18 prohibit caching TMDB information for
longer than six months. This application uses the much shorter
`TMDB_METADATA_TTL_MS` period of 24 hours for both in-memory and persisted
metadata. Once that period expires, request history refreshes the metadata and
does not display the expired title/year when refresh fails.

## Release review

Before each release that materially changes TMDB integration, a reviewer must:

1. Re-read the current [API Terms of Use](https://www.themoviedb.org/api-terms-of-use),
   [official API FAQ](https://developer.themoviedb.org/docs/faq), and
   [Logos & Attribution](https://www.themoviedb.org/about/logos-attribution) page.
2. Confirm the project remains eligible for its intended TMDB license. If its
   use is or becomes commercial, obtain the required written commercial
   agreement before release.
3. Confirm the cache limit is still at least 24 hours; shorten the constant and
   refresh behavior first if the terms become stricter.
4. Confirm the exact required notice, TMDB destination link, and approved logo
   are still current. Do not modify logo color, proportions, orientation, or
   geometry.
5. Verify `/crediti` in the development bot and confirm the logo asset is bundled
   in the Serverless artifact.
6. If API access is terminated, disable lookups and promptly purge cached TMDB
   content as required by the current terms.
