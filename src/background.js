// Background worker: opens the library for content scripts (which cannot create
// tabs) and mirrors the 5-hour session usage on the toolbar icon.
const ext = globalThis.browser || globalThis.chrome;

function libraryUrl(chatId, view) {
	const hash = view ? `#${view}` : chatId ? `#${encodeURIComponent(chatId)}` : '';
	return ext.runtime.getURL(`src/pages/library/library.html${hash}`);
}

ext.runtime.onMessage.addListener((msg, sender) => {
	if (msg?.type === 'cc:open-library') {
		ext.tabs.create({ url: libraryUrl(msg.chatId, msg.view) });
		return;
	}

	if (msg?.type === 'cc:badge' && sender?.tab?.id != null) {
		const text = typeof msg.text === 'string' ? msg.text.slice(0, 4) : '';
		const color = msg.pct >= 90 ? '#c2362f' : msg.pct >= 75 ? '#c98a1a' : '#3b4a7a';
		// Per tab: the number belongs to the Claude tab that reported it and goes away with that tab.
		const tabId = sender.tab.id;
		const action = ext.action;
		action.setBadgeText({ text, tabId });
		action.setBadgeBackgroundColor({ color, tabId });
		if (action.setBadgeTextColor) action.setBadgeTextColor({ color: '#ffffff', tabId });
	}
});
