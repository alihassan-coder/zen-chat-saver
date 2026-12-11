# Changelog

All notable changes to Zen. Dates are release dates.

## 1.4.1 · 11 December 2026 · "Listen"

Found with a real claude.ai screenshot: Zen was connected and saw the private chat, but never noticed the
message being sent ("Last message seen: none yet"), so it never learned the chat and Save had nothing to keep.

- **A sent message is now recognised by what it is, not by one exact address**: any streamed reply from
  claude.ai's API counts, whatever path claude.ai uses today. The chat id is read from the address, the
  request body (also when it is packed inside a `Request` object), or the reply stream itself.
- Replies streamed as **newline-delimited JSON** are read as well as server-sent events.
- Reading the chat from the page matches more of claude.ai's current markup.
- **Connection check** gains a "Messages on screen" line, so you can see whether Zen can read the page.
- The "Alt C." shortcut hint no longer leaves its full stop on a line of its own.

## 1.4.0 · 11 December 2026 · "Glass"

### Save on Claude, made sturdy
- **Three independent ways to get the chat**, so a change on claude.ai no longer stops Save:
  the site's own conversation data (now matched more loosely), the turns Zen sees streaming by, and
  **the messages shown on the page itself**. Zen saves the most complete one.
- **Save is never stuck**: if Zen can't learn the chat's id, it saves the chat under a local id.
- **Clearer messages** when something goes wrong ("Zen could not read this chat yet…" instead of a
  silent failure), and the reason shows up in **Guide → Connection check**.
- Incognito detection also reads the page's "You're incognito" heading and incognito badges; a switched-off
  incognito toggle on a normal chat no longer counts.

### Apple glass, done right
- A real frosted-glass material on the panel, popovers, notifications, banner, dialog, Zen button and Save
  button: light or graphite tint, 24 px blur with boosted saturation, hairline edge, lit top edge and soft
  depth. Controls inside use Apple's translucent system fills.
- **Light mode fixed**: the library's glass was nearly transparent on the near-white page; it now reads as
  proper panes. Dark glass lost its warm cast.
- Solid fallbacks when the browser can't blur or the system asks for less transparency.

### UI fixes
- Connection check values no longer get cut off (and the panel no longer scrolls sideways).
- Status dots are green / red / grey instead of all orange; "where to find it" lines in the Guide are quiet grey.
- "Save" wording is consistent everywhere.
- Tests now keep their downloads out of your Downloads folder and wait for their local server properly.

## 1.3.0 · 9 December 2026 · "Quiet"

The first public release under the name **Zen** (formerly *Cairn*).

### Looks built in
- **Status line** instead of a pill: plain small text on the message box in the site's own font,
  `Chat 41% · Cache 3:42 · Session 12% · Week 33% · Draft 9 tokens`. It never covers the site's text; when
  there's no free space it rests on the box's border like a form legend. Click it for the details.
- **Simple Zen button** (32 px, no progress ring) and a plain **Save / Saved** chip.
- **Panel**: solid surface, sentence-case labels, rows without icon tiles.
- **New palette**: white, black and one orange, in light and dark. Removed glows, gradient sheens,
  shimmer, sparkle icons and decorative accent bars.
- **New logo**: an open ring with one orange dot where it opens, the one conversation you keep.
- Bundled **Mona Sans** and **Geist Mono** for the library and popup; nothing loads from the network.

### Library
- **Custom dropdowns** (keyboard, type-ahead, Esc), thin **scrollbars**, a **Theme** setting
  (Auto / Light / Dark).
- **Collapsible sidebar** (`[`), remembered between visits; a slide-over drawer on narrow windows.

### Reliability
- **Save on Claude is far more robust**: the chat id is learned when the conversation is created; the turns
  of the open chat are kept in memory, so Save works even when the site won't return a private chat; the
  Save dialog opens instantly.
- **Save to library** from the panel for any open chat, as a safety net.
- **Connection check** (panel → Guide) shows what Zen can see on the page.
- Zen now draws in its **own isolated layer** and positions everything by measuring the page, so site
  redesigns and new input fields can't make it overlap or disappear.
- ChatGPT's newer plain-textarea message box is supported for the draft counter, Insert and snippet codes.

### New small features
- Copy the last answer, download the open chat as Markdown, reuse your earlier prompts, keyboard
  navigation in the panel (`/`, arrows, Enter, Esc).

### Under the hood
- 52 unit tests, browser harnesses for both sites and the library, and an end-to-end run of the real built
  extension in Chrome.

## 0.12.0 and earlier

Released as *Cairn for Claude and ChatGPT* (and before that, *Cairn for Claude* / *Claude Counter*).
