(() => {
	'use strict';

	// The one list of everything Zen can do and where to find it. The in-page Guide tab and the
	// library's Guide page both render this, so a new feature only needs a line here to be discoverable.
	const CC = (globalThis.Zen = globalThis.Zen || {});

	// site: 'both' | 'claude' | 'chatgpt'. where: the plain-language place to click.
	const FEATURES = [
		{ group: 'Keep chats', title: 'Save an incognito / temporary chat', where: 'The Save button next to the round Zen button. Or Ctrl+Shift+S', text: 'Stored only in this browser. New messages are added automatically.', site: 'both' },
		{ group: 'Keep chats', title: 'Library with search', where: 'Zen button, then Open library', text: 'Search words, "exact phrases" and -excluded words. Sort, filter, star, tag, add notes.', site: 'both' },
		{ group: 'Keep chats', title: 'Export and back up', where: 'Library, ... menu and Settings', text: 'Markdown, Markdown with front matter, web page, text, JSON, PDF. One-file backup and restore.', site: 'both' },
		{ group: 'Move into the message box', title: 'Quote selected text', where: 'Select text on the page, then press the Quote button', text: 'Puts the selection into your message as a quote, ready for your reply.', site: 'both' },
		{ group: 'Move into the message box', title: 'Insert the last answer, your last message, or its code', where: 'Zen button, Insert tab', text: 'One click puts it into the message box. If the site blocks that, it is copied for you to paste.', site: 'both' },
		{ group: 'Move into the message box', title: 'Insert the last 3, 5 or 10 messages', where: 'Zen button, Insert tab', text: 'Carry the recent conversation into a new question.', site: 'both' },
		{ group: 'Move into the message box', title: 'Continue an older saved chat', where: 'Zen button, Saved tab, then Insert as context', text: 'Adds a saved chat as background so a brand-new chat can carry on from it.', site: 'both' },
		{ group: 'Move into the message box', title: 'Snippet codes', where: 'Type {{code}} in any message', text: 'Make a short code under Snippets (like review). Type {{review}} in a message and it becomes your saved prompt before you send. Also listed in the Zen button, Insert tab.', site: 'both' },
		{ group: 'Move into the message box', title: 'Fork from any message', where: 'Library, arrow button on a message', text: 'Copies a prompt that continues from that point in a new chat.', site: 'both' },
		{ group: 'Stay in control', title: 'Context meter and handoff prompt', where: 'Zen button, Now tab', text: 'See how full the chat is. Insert or copy a summary request to move to a fresh chat.', site: 'both' },
		{ group: 'Stay in control', title: 'Token count while you type', where: 'Bottom-left of the page', text: 'Rough size of the message you are writing.', site: 'both' },
		{ group: 'Stay in control', title: 'Usage bars, reset timer and pace hint', where: 'Under the message box', text: 'Session and weekly limits, alerts at 80% and 95%, and a warning if you will run out early.', site: 'claude' },
		{ group: 'Stay in control', title: 'Which model answered', where: 'Library, on each answer', text: 'Shows the model name next to every ChatGPT answer.', site: 'chatgpt' },
		{ group: 'Shared accounts', title: 'Private-chat warning', where: 'Top of a new normal chat', text: 'Normal chats show in everyone\'s history. One click starts a private chat instead.', site: 'both' },
		{ group: 'Shared accounts', title: 'Passcode lock', where: 'Library, Settings, Shared account', text: 'Hides your library, the popup and recent chats until you enter the passcode.', site: 'both' },
		{ group: 'Shared accounts', title: 'Panic hide', where: 'Ctrl+Shift+H on any page', text: 'Blurs everything instantly. Press again to show.', site: 'both' },
		{ group: 'Safety', title: 'Rescue unsent messages', where: 'Zen button, Now tab', text: 'A message you were typing survives a crash or reload. Never kept in incognito chats.', site: 'both' },
		{ group: 'Safety', title: 'Back-up reminder', where: 'Zen button, Now tab', text: 'A nudge when you have not backed up for a while.', site: 'both' },
		{ group: 'Shortcuts', title: 'Open Zen', where: 'Alt+C', text: 'Opens or closes the Zen panel on the page.', site: 'both' },
		{ group: 'Shortcuts', title: 'Library shortcuts', where: 'Library, press ?', text: '/ search, j and k move between chats, f focus mode.', site: 'both' }
	];

	/** Features that apply on this site, grouped in order: [{ group, items: [...] }]. */
	function forSite(siteId) {
		const groups = [];
		for (const f of FEATURES) {
			if (f.site !== 'both' && f.site !== siteId) continue;
			let g = groups.find((x) => x.group === f.group);
			if (!g) groups.push((g = { group: f.group, items: [] }));
			g.items.push(f);
		}
		return groups;
	}

	CC.features = { FEATURES, forSite };
})();
