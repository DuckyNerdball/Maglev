---
title: "Contribute to the docs"
description: "How to report a mistake in Maglev Docs, edit a Markdown or MDX page, run the generators and voice lint, and build the documentation site locally."
sidebar:
  order: 2
---

The Maglev docs live in `docs-site/` in the [Maglev repository](https://github.com/Kaos599/Maglev). They are written in Markdown and MDX, built with Astro and Starlight, and published at [harshdayal.dev/maglev/docs](https://harshdayal.dev/maglev/docs).

## Report a mistake

Open an issue on [GitHub](https://github.com/Kaos599/Maglev/issues) with the page address, the sentence that is wrong, and what you expected it to say. A screenshot helps. If you already know the fix, you can go straight to a pull request.

## Edit a page

Every page has an **Edit page** link that opens it on GitHub. Edit the file there and open a pull request against `dev`. Keep a change to one page and one reason, so it is easy to review.

## Do not edit generated pages

Some pages are generated, and they start with a comment that names the script that writes them. Your edit would be overwritten by the next `npm run gen`. Edit the source instead:

- `docs-site/data/settings-notes.yaml` for Settings descriptions, defaults and tips
- `docs-site/data/error-notes.yaml` for error messages and what to do
- `docs-site/data/sites-extra.yaml` for supported-site notes

Other generated pages follow the app: its settings, error codes, supported hosts, tips and release notes. When the app changes, run `npm run gen` and commit the result.

## Voice and style

Write plain, calm English to one person, in the present tense. Name buttons and settings exactly as they appear, in **bold**. Keep sentences short and put one idea in each. Say what happened and what to do next. No exclamation marks, no marketing words, no filler, and no jargon such as engine internals or raw hashes on user pages. Keep legal statements neutral: Maglev hosts nothing, and whether a download is legal depends on the content and your country.

## Build and check locally

You need Node 22.23.4 or later. From the repository root:

```bash
cd docs-site
npm ci
npm run gen
npm run lint:voice
npm run build
```

- `npm ci` installs the pinned dependencies.
- `npm run gen` regenerates the generated pages. Run it again after you change a notes file.
- `npm run lint:voice` checks hand-written pages for banned words and style rules.
- `npm run build` checks that generated pages are current, runs the voice check, then builds the site and its links.

`npm run dev` serves the site while you write, and `npm run preview` serves the built copy. If you only change prose, `npm run lint:voice` is the quick check.

## Contribute to the app

For code changes to Maglev itself, read [CONTRIBUTING.md](https://github.com/Kaos599/Maglev/blob/dev/CONTRIBUTING.md) and the public handbook, starting at [handbook/README.md](https://github.com/Kaos599/Maglev/blob/dev/handbook/README.md). It covers the architecture, tests, state machines, and what makes a pull request easy to merge.
