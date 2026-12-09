(() => {
	'use strict';

	// The one place that knows each site's address. The library uses it to open a saved chat's original page or to
	// start a new private chat there; the site adapters keep everything about how a site's pages and data look.
	const CC = (globalThis.Zen = globalThis.Zen || {});

	CC.sites = {
		claude: { name: 'Claude', origin: 'https://claude.ai', privateChat: '/new?incognito' },
		chatgpt: { name: 'ChatGPT', origin: 'https://chatgpt.com', privateChat: '/?temporary-chat=true' }
	};

	/** Registry entry for a saved chat. Chats saved before ChatGPT support have no site and are Claude chats. */
	CC.siteOf = (chat) => CC.sites[chat?.site] || CC.sites.claude;

	/** Is this a chat address we would open? Only the known sites over https. */
	CC.isKnownChatUrl = (url) => {
		try {
			const u = new URL(url);
			return u.protocol === 'https:' && Object.values(CC.sites).some((s) => new URL(s.origin).host === u.host);
		} catch {
			return false;
		}
	};
})();
