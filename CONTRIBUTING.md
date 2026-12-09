# Contributing to Zen 🟠

First: thank you. Zen is a small, calm tool, and every bug report, idea and pull request makes it calmer.
You don't need to be an expert to help. You need curiosity and maybe ten minutes.

## Ways to help (pick your adventure)

| You have… | Do this |
| --- | --- |
| 2 minutes | ⭐ Star the repo, or tell a friend who lives in incognito chats |
| 5 minutes | 🐛 [Report a bug](https://github.com/alihassan-coder/zen-chat-saver/issues/new?template=bug_report.yml) (screenshots of **Zen panel → Guide → Connection check** are gold) |
| 10 minutes | 💡 [Suggest a feature](https://github.com/alihassan-coder/zen-chat-saver/issues/new?template=feature_request.yml) |
| An evening | 🛠️ Fix an issue labelled `good first issue` |
| A weekend | 🌍 Teach Zen a new chat site (see "Adding a site" below) |

## The 60-second setup

```bash
git clone https://github.com/alihassan-coder/zen-chat-saver.git
cd zen-chat-saver
npm test                 # no install step: plain JavaScript, zero dependencies
```

Load the folder in your browser: `chrome://extensions` → Developer mode → **Load unpacked** → pick the repo
folder. Edit a file, press the reload ↻ button on Zen's card, refresh the chat tab. That's the whole loop.

## Before you open a pull request

Run what applies to your change. The checklist is short on purpose:

```bash
npm test                                  # always (unit, security and layout rules)
tests/run-browser-test.sh light claude    # if you touched src/content or src/sites (also: dark, chatgpt)
tests/run-library-test.sh light           # if you touched src/pages (also: dark)
npm run build                             # makes sure the zip builds
```

Changed something you can see? Add a before/after screenshot to the PR. Changed the look of a README
picture? `npm run screenshots` regenerates them.

## House rules (the short version)

Zen has a few non-negotiables. Tests enforce most of them, so you'll find out quickly:

1. **Privacy first.** Nothing leaves the user's device. No analytics, no remote code, no new hosts, no
   new permissions without a very good reason written in the PR.
2. **Never send anything for the user.** Zen may fill the message box; the user presses Enter.
3. **Shared code never names a site** (`src/content`, `src/core`), and sites never reach into each other.
4. **No `innerHTML`, no `eval`.** Build DOM with `createElement` and `textContent`.
5. **Built-in, not bolted-on.** Zen's on-page UI lives in its shadow-root layer, is placed by measurement,
   uses the site's font and stays small. If it covers the site's text or controls, it's a bug.
6. **Plain finish.** White, black and one orange. No glows, gradients, sparkles or confetti (yes, really).
7. **Motion with manners.** Transform and opacity only, under 300 ms, exits faster than entries, nothing
   for keyboard-opened UI, and always a `prefers-reduced-motion` fallback.
8. **Plain words.** Labels say what happens ("Save", "Copy last answer"). No jargon in the UI.

## Code style

- Plain modern JavaScript, tabs, single quotes, semicolons. Small functions with a comment that says
  *why*, not *what*.
- Each content file is an IIFE that hangs its module on `globalThis.Zen` (`CC` inside the file).
- Tests use Node's built-in runner (`node --test`). New behaviour gets a test; a fixed bug gets the test
  that would have caught it.
- Commit messages: imperative and specific. "Keep the status line off the site's greeting", not "fix stuff".

## Adding a site

A site is two files plus a manifest entry:

1. `src/sites/<site>/bridge.js` runs in the page (MAIN world) and uses `window.__zen`
   (`onRequest`, `onResponse`, `readStream`, `handle`, `post`) to report `cc:generation_start`,
   `cc:generation_end`, `cc:conversation` and, ideally, `cc:turn`.
2. `src/sites/<site>/adapter.js` sets `Zen.site`: `id`, `name`, `conversationIdFromPath`, `isTemporary`,
   `composer`, `contextLimit`, `parseChat`, `metrics`, `fetchConversation`, `chatUrl`.
3. Add the MAIN-world bridge and the isolated bundle to `manifest.json` (copy an existing pair). A unit
   test checks load order and that the two worlds never mix.

Look at `src/sites/chatgpt/` for a compact example.

## Reporting a security problem

Please don't open a public issue. See [SECURITY.md](SECURITY.md).

## Be kind

Everyone here follows the [Code of Conduct](CODE_OF_CONDUCT.md). Short version: be the person you'd want
reviewing your first pull request.

Thanks for making Zen better. 🧘
