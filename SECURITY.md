# Security policy

Zen handles private conversations, so we take security reports seriously and we're grateful for them. 🙏

## Supported versions

Only the latest release gets fixes. Please update before reporting.

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Use GitHub's private reporting instead: go to the repository's **Security** tab →
**Report a vulnerability** (<https://github.com/alihassan-coder/zen-chat-saver/security/advisories/new>).

Helpful to include:
- what an attacker could do (for example: read saved chats, run code in the library page, forge messages
  between the page and the extension),
- steps to reproduce, and the browser and Zen version,
- whether the site (claude.ai / chatgpt.com) has to be compromised or behave unusually.

You'll get an acknowledgement within a few days. Once a fix ships we'll credit you in the changelog,
unless you'd rather stay anonymous.

## What's in scope

- The extension code in this repository: content scripts, the page-world bridge, the library and popup
  pages, storage and the passcode lock.

Out of scope: problems in claude.ai or chatgpt.com themselves, and attacks that need someone who already
controls your unlocked computer (saved chats are deliberately not encrypted; the passcode lock is a privacy
screen, not encryption).
