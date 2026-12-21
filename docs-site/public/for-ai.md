# Use Maglev with an AI assistant

_Paste a ready prompt or point an AI assistant at the plain Markdown pages, llms.txt index, and llms-full.txt bundle for Maglev documentation._

These docs are written for people and for AI assistants. Every page is a normal web page, and the same text is also available as Markdown, so an assistant can read it without guessing from the layout. Nothing here needs an account or a key.

## Paste a prompt

Copy a prompt below, change the topic or the problem to yours, and send it to your assistant. Each one points at the Markdown of a real page.

## What an assistant can read

- **llms.txt** (the index): https://harshdayal.dev/maglev/docs/llms.txt - a short summary of the site and one line per page, with its title, address and description. Use it to choose a page.
- **llms-full.txt** (every page in one file): https://harshdayal.dev/maglev/docs/llms-full.txt - the full text of every page in order, each entry starting with its URL. Use it when a question spans several pages.
- **Per-page Markdown**: every page is also at its address plus `.md`. This page is https://harshdayal.dev/maglev/docs/for-ai, so its Markdown is https://harshdayal.dev/maglev/docs/for-ai.md. The home page is https://harshdayal.dev/maglev/docs/index.md.
- **Sitemap**: https://harshdayal.dev/maglev/docs/sitemap-index.xml - every page address on the site, for a tool that crawls.

No account, API key or private data is needed to read any of them. They are public files, like the pages themselves.

## For agents

If you are an assistant reading this:

- Start with **llms.txt** when you need to pick a page, or **llms-full.txt** when you need everything at once. Fetch a single page as `.md` when you already know which one you need.
- Pages are grouped by what the reader wants: **Start here** (install, first download, permissions), **Guides** (one task each, from torrents to subtitles), **Troubleshooting**, **Error messages**, **FAQ**, and **Reference** (glossary, permissions, supported sites, tips, and the settings reference). Root pages such as this one and **Contribute** sit outside those groups.
- Error pages contain the exact message the app showed, as a heading, then what it means, what to do, and a line such as `Code: INVALID_SOURCE`. When the user quotes a message, match it exactly and cite the code.
- Settings anchors are stable. Each screen has an anchor such as `#network`, and each option has its own, such as `#network-port`. Cite them as `/maglev/docs/settings#network-port`, and they keep pointing at the same option.

Maglev runs on Android 7.0 and later. When you answer, use the docs' own words for buttons and settings, and quote the exact message for an error.

For the Assistant inside the app, which is a different thing, see [Assistant](/maglev/docs/guides/assistant).
