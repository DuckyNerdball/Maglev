# Maglev Docs Site

User documentation for Maglev on Android, built with [Astro](https://astro.build) and [Starlight](https://starlight.astro.build). Published to `https://harshdayal.dev/maglev/docs`.

## Requirements

- Node `>= 22.23.4` (Astro 7 requirement)

## Commands

```bash
npm ci              # install pinned dependencies
npm run gen         # regenerate settings, errors, supported sites, changelog, tips, and install partial
npm run gen:check   # fail if any generated file is stale or missing notes
npm run lint:voice  # check hand-written pages for banned phrases and style rules
npm run build       # runs gen:check, lint:voice, then astro build (with link validation + Pagefind search)
npm run preview     # serve dist/ locally to test search and links
```

## How generated pages work

Do not edit generated pages directly (they start with a comment stating the generator script). Edit the corresponding YAML notes file in `data/` instead:

- `data/settings-notes.yaml` — descriptions, defaults, and tips for every entry in `utils/settingsIndex.ts`
- `data/error-notes.yaml` — plain-English explanations and steps for every user-visible error code
- `data/sites-extra.yaml` — photo sites, music sites, cloud share links, and sign-in support notes

The guides index is generated from the guide files' frontmatter. Screenshots live in `public/screens/` and are listed in `screens.yaml`.

Run `npm run gen` after editing a notes file or when the app changes settings, error codes, supported hosts, tips, or release notes.
