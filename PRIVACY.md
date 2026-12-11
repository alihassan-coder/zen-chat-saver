# Privacy policy

**Short version: Zen keeps everything on your device. It has no servers, no accounts, no analytics and no
remote code. The only websites it talks to are the chat sites you are already using.**

_Last updated: 11 December 2026 (version 1.4.0)._

## What Zen stores, and where

Everything is kept in your browser's own extension storage (`chrome.storage.local`) on your computer:

| What | When | Why |
| --- | --- | --- |
| Chats you save (title, messages, notes, tags, the chat's address, which site and account it came from) | Only when you press **Save**, or after you saved a chat (new messages are added), or if you turn on auto-save | Your library |
| Your settings and snippets | When you change them | So Zen remembers your choices |
| An unsent message you were typing | Only in **normal** chats, if "Rescue unsent messages" is on | So a crash or reload can't lose it. Never in incognito or temporary chats. |
| A passcode check value (salted, derived with PBKDF2) | Only if you turn on the passcode lock | To hide the library from casual snooping |

While a chat is open, Zen also keeps the turns it has seen **in memory only**, and can read the messages
shown on the page, so you can still save a private chat if the site refuses to return it. That memory disappears when you close or reload the tab,
and nothing from it is written anywhere unless you press Save.

Saved chats are **not encrypted**. Anyone with access to your computer account and browser profile could
read them. Delete chats you no longer want; **Settings → Delete all saved data** removes everything.

## What Zen sends, and to whom

- **To the chat site you are on** (`claude.ai`, `chatgpt.com`, `chat.openai.com`): Zen reads the open
  conversation and, on Claude, your usage limits, using the page's own signed-in session. These are the
  same kinds of requests the site's own page makes.
- **To anyone else:** nothing. No analytics, telemetry, crash reports, fonts, images or scripts are loaded
  from the network. The fonts and the tokenizer are bundled inside the extension.

## Permissions

| Permission | Used for |
| --- | --- |
| `storage`, `unlimitedStorage` | Keeping your saved chats, settings and snippets on your device |
| `clipboardWrite` | The Copy buttons |
| Content scripts on `claude.ai`, `chatgpt.com`, `chat.openai.com` | Showing Zen on those sites and reading the chat you choose to save |

Zen asks for no access to other websites, your browsing history, tabs or downloads.

## Your control

- Export or back up everything at any time (Library → ⋯ menu and Settings).
- Turn individual features off in Settings.
- Uninstalling Zen removes all of its stored data from your browser.

## Contact

Questions or concerns: open an issue at
<https://github.com/alihassan-coder/zen-chat-saver/issues>. For security problems, see [SECURITY.md](SECURITY.md).

Zen is an independent project and is not affiliated with Anthropic or OpenAI.
