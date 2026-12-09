# Changelog

All notable changes to Zen. Dates are release dates.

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
