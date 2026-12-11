<p align="center">
  <img src="icons/icon128.png" width="96" height="96" alt="Zen logo: a white ring with one orange dot">
</p>

<h1 align="center">Zen: Chat Saver for Claude and ChatGPT</h1>

<p align="center">
  Keep the incognito Claude chats and temporary ChatGPT chats you care about, privately, on your own computer.<br>
  Plus a quiet live view of how full your chat is, your usage limits and your token counts.
</p>

<p align="center">
  <a href="https://github.com/alihassan-coder/zen-chat-saver/releases/latest"><b>Download the latest release</b></a> ·
  <a href="#install">Install</a> ·
  <a href="#features">Features</a> ·
  <a href="PRIVACY.md">Privacy</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-1d1d1f">
  <img alt="Chrome, Edge, Brave, Firefox" src="https://img.shields.io/badge/Chrome%20%C2%B7%20Edge%20%C2%B7%20Brave%20%C2%B7%20Firefox-supported-1d1d1f">
  <img alt="No servers, no tracking" src="https://img.shields.io/badge/data-stays%20on%20your%20device-ff9f0a">
  <img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-1d1d1f">
</p>

---

## Why

Incognito chats on claude.ai and temporary chats on chatgpt.com are great for privacy: they never show up
in the site's history. But sometimes a private chat turns out to be worth keeping. **Zen lets you save
exactly those chats into a private library that lives only in your browser**, and read them later in a
clean reader. Nothing is uploaded anywhere.

It also adds a small, built-in-looking status line to the message box, so you always know how full the
chat is and how much of your usage you have left.

## Screenshots

| On the chat page (light) | On the chat page (dark) |
| --- | --- |
| ![Zen's status line and Save button beside the message box, light theme](docs/screenshots/in-chat-light.png) | ![Zen's status line and Save button beside the message box, dark theme](docs/screenshots/in-chat-dark.png) |
| ![The Zen panel: how full the chat is and quick actions, light theme](docs/screenshots/panel-light.png) | ![The Zen panel: how full the chat is and quick actions, dark theme](docs/screenshots/panel-dark.png) |

| Library (light) | Library (dark) |
| --- | --- |
| ![The library with saved chats and the reader, light theme](docs/screenshots/library-light.png) | ![The library with saved chats and the reader, dark theme](docs/screenshots/library-dark.png) |
| ![Sorting a list with Zen's dropdown](docs/screenshots/library-dropdown-dark.png) | ![The library with the sidebar collapsed to a slim rail](docs/screenshots/library-collapsed-dark.png) |

> The pictures are taken from the real extension code running on Zen's own test pages, not on the real
> websites. Recreate them with `npm run screenshots`.

## Features

### Keep your private chats
- **Save chat** in any Claude incognito or ChatGPT temporary chat, with a title you choose. New messages
  are added to the same saved chat automatically.
- **Save that keeps working when a site changes.** Zen gets the chat three ways: the site's own data, the
  turns it sees while you talk (kept in memory only), and the messages shown on the page. It saves the most
  complete copy, so Save still works if the site refuses to return a private chat. Nothing is written until
  you press Save.
- **Library** with search (`"exact phrase"`, `-exclude`), sort, filters, stars, `#tags`, notes and a
  jump-to-prompt list. Chats are grouped by date.
- **Continue a chat** in a new conversation, or **fork from any message**: Zen writes the prompt for you.
- **Export** to Markdown (also with front matter for Obsidian), a self-contained web page, text, JSON or
  PDF. One-file **backup and restore**.

### Know where you stand
- A quiet **status line** on the message box: `Chat 41% · Cache 3:42 · Session 12% · Week 33% · Draft 9 tokens`.
  Click it for a breakdown with bars and a "you will hit the limit in…" pace hint.
- **Context warnings** at 70% and 90%, with a one-click handoff prompt to move to a fresh chat.
- **Usage alerts** at 80% and 95% of your Claude session or weekly limit, and the session % on the toolbar icon.

### Write faster
- **Insert** into the message box in one click: the last answer as a quote, its code, your last message,
  the last 3, 5 or 10 messages, your earlier prompts, a summary or handoff request.
- **Quote** any text you select on the page.
- **Snippet codes**: save a prompt as `review`, type `{{review}}` in any message and it expands before you
  send. `{{date}}` and `{{blanks}}` are filled in for you. Nothing is ever sent for you.
- **Rescue unsent messages** after a crash or reload (never in private chats).
- **Copy the last answer** or **download the open chat as Markdown** from the panel.

### For shared accounts
- A gentle warning on new normal chats (they appear in everyone's history), with a one-click switch to a
  private chat.
- An optional **passcode lock** for the library and the popup, and **panic hide** (`Ctrl+Shift+H`).

### Made to feel built in
- Draws in its own isolated layer, positioned by measuring the site's message box, so site redesigns,
  new input fields and theme switches don't break it or make it overlap.
- Uses the site's own font, follows its light or dark look, and stays small.
- Apple-style frosted glass in light and dark, with solid fallbacks; light, dark and auto themes in the
  library; a collapsible sidebar (`[`), keyboard-friendly dropdowns.
- A **Connection check** (panel → Guide) shows what Zen can see on the page, if something ever stops working.

## Install

### From a release (recommended)
1. Download `zen-<version>.zip` from the [latest release](https://github.com/alihassan-coder/zen-chat-saver/releases/latest) and unzip it.
2. **Chrome, Edge, Brave or any Chromium browser:** open `chrome://extensions` (or `edge://extensions`,
   `brave://extensions`), turn on **Developer mode**, click **Load unpacked**, and pick the unzipped folder.
3. **Firefox:** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…**, and pick
   `manifest.json` inside the folder (temporary add-ons are removed when Firefox closes).
4. Pin Zen from the puzzle-piece menu so its icon stays visible.

Requires Chrome 111+ or Firefox 142+.

> **Keep the folder where it is.** The browser loads the extension from that folder, and your saved chats
> belong to that installation. Before removing or moving Zen, use **Library → Settings → Back up**.

### From source
```bash
git clone https://github.com/alihassan-coder/zen-chat-saver.git
cd zen-chat-saver
npm test          # unit, security and layout tests
npm run build     # writes dist/zen-<version>.zip and dist/unpacked/
```
Then load `dist/unpacked/` as above. No dependencies to install.

## How to use
1. Open an **incognito chat** on claude.ai or a **temporary chat** on chatgpt.com and send a message.
2. Press **Save** next to the round Zen button (or `Ctrl/Cmd+Shift+S`) and give the chat a title.
3. Open the **library** from the toolbar icon or the Zen panel to read, search, export or continue it.

The round Zen button (or `Alt+C`) opens the panel: **Now** (how full the chat is, quick actions),
**Insert**, **Saved** and **Guide** (every feature and where to find it).

### Keyboard shortcuts
| Where | Keys | Does |
| --- | --- | --- |
| Chat page | `Alt+C` | Open or close the Zen panel |
| Chat page | `Ctrl/Cmd+Shift+S` | Save the open private chat |
| Chat page | `Ctrl+Shift+H` | Panic hide: blur the page and Zen |
| Panel | `/`, `↑` `↓`, `Enter`, `Esc` | Search, move, run, close |
| Library | `/` · `j` `k` · `f` · `[` · `?` | Search · next/previous chat · focus mode · sidebar · help |

## Privacy

- **Everything stays on your device**, in the browser's extension storage. No accounts, servers,
  analytics or remote code.
- Zen only talks to the site you are on (claude.ai, chatgpt.com), using that page's own session, to read
  the chat you save and your usage.
- Permissions: `storage`, `unlimitedStorage` (saved chats), `clipboardWrite` (copy buttons). Content
  scripts run only on `claude.ai`, `chatgpt.com` and `chat.openai.com`.
- Saved chats are not encrypted; the passcode lock hides them from casual snooping only.

Full details: [PRIVACY.md](PRIVACY.md).

## How it works

```
page world (runs inside the site)                 Zen's content script (isolated)
  src/injected/core.js   wraps fetch, watches   ── private MessagePort ──►  src/content/bridge-client.js
  src/sites/<site>/bridge.js  reads the site's                               src/content/boot.js wires it up:
  own chat data, usage and reply streams                                     saver, panel, status line, library hand-off
```

- The page-world script only observes the site's own requests and answers a few read requests over a
  private channel; the content script validates everything it receives.
- Everything Zen draws lives in one shadow root (`src/content/layer.js`). The layer finds the message box
  by its shape, measures it every frame something moves, picks a spot that covers no page text, and
  follows the site's colours and font.
- Token counts are local estimates from the bundled `o200k_base` tokenizer.

## Project structure

```
manifest.json              Manifest V3, one MAIN-world bridge + one isolated bundle per site
icons/                     logo (icon.svg is the source, PNGs are renders)
src/
  background.js            opens the library; mirrors session % on the toolbar badge
  injected/core.js         page-world fetch observer and private message port
  sites/claude, chatgpt/   per-site adapter (parsing, detection) and page-world bridge
  content/                 in-page UI shared by every site: layer, status line (hud), panel,
                           dock + save (incognito), insert, quote, snippets, toast, diagnostics
  core/                    site-agnostic: store, tokens, compose, lock, icons, theme.css
  pages/library, popup     extension pages; pages/shared: dropdown + theme switching
  fonts/, vendor/          bundled fonts (OFL) and tokenizer (MIT)
tests/                     unit tests, browser harnesses, and an end-to-end run of the real extension
scripts/                   build, icon rendering, font embedding, README screenshots
docs/screenshots/          the pictures in this README
```

Rule enforced by a test: shared code never names a site, and sites never reach into each other. Adding a
site is one `bridge.js`, one `adapter.js` and two manifest entries (see `src/sites/claude/` for the shape).

## Development

```bash
npm test                                   # 50+ unit, security and layout tests (Node 20+)
tests/run-browser-test.sh light claude     # real content scripts on a mock page (also: dark, chatgpt)
tests/run-library-test.sh dark             # drives the library page end to end
npm run build                              # tests, then dist/zen-<version>.zip
npm install --no-save puppeteer-core && CHROME=/usr/bin/google-chrome npm run e2e   # the real extension in Chrome
npm run screenshots                        # regenerate docs/screenshots
```

The browser tests need Google Chrome and Python 3. The end-to-end run drives the built extension against a
local fake of both sites, so after a site changes its markup or API, check by hand too.

## Honest limits

- **ChatGPT's web backend is undocumented** and changes often. Zen reads what the page itself loads plus
  one read of the open conversation with the page's own session; the context size shown is an estimate.
  There is no cache timer or usage bar on ChatGPT.
- **Claude** usage, cache timing and context size come from what claude.ai sends; they are estimates too.
- Zen is not affiliated with Anthropic or OpenAI.

## Licence

MIT, see [LICENSE](LICENSE). Bundled third-party code and fonts are listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
