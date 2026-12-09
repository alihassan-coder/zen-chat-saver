(() => {
	'use strict';

	// Hand-off from the library to a chat site, in two modes:
	//  open   - the user pressed "Open chat". We first check that the chat can still be reached. If the site
	//           cannot show it (deleted, incognito chats vanish, wrong account), we offer to add the whole saved
	//           conversation to a new private chat instead.
	//  insert - we are on a fresh chat page: put the saved conversation in the message box. Never sent for you.
	const CC = (globalThis.Zen = globalThis.Zen || {});
	const CHECK_MS = 15000; // how long we wait for the site to show the chat before asking
	const COMPOSER_MS = 20000;

	class Resume {
		constructor() {
			this.pending = null;
			this.seen = new Set(); // chats the page has loaded successfully (events can arrive before init finishes)
			this.missing = new Set(); // chats the site refused to give us (same reason)
			this.timer = null;
			this.bar = null;
		}

		async init() {
			let p = null;
			try {
				p = await CC.store.getPending();
			} catch {
				return;
			}
			if (!p || (p.site && p.site !== CC.site.id)) return; // meant for the other site's tab
			if (p.mode === 'insert') return this._insert(p);
			if (p.mode !== 'open' || CC.site.conversationIdFromPath(location.pathname) !== p.chatId) return;
			this.pending = p;
			if (this.seen.has(p.chatId)) return this._done();
			if (this.missing.has(p.chatId)) return this._ask('This chat is no longer on the site.');
			this.timer = setTimeout(() => this._ask('We could not confirm this chat opened.'), CHECK_MS);
		}

		/** The page loaded this chat's data: it is reachable. */
		onConversation(id) {
			this.seen.add(id);
			if (this.pending && id === this.pending.chatId) this._done();
		}

		/** The site refused to give us this chat. */
		onMissing(id) {
			if (id) this.missing.add(id);
			if (this.pending && id === this.pending.chatId) this._ask('This chat is no longer on the site.');
		}

		_done() {
			clearTimeout(this.timer);
			this.pending = null;
			CC.store.clearPending().catch(() => {});
			this.bar?.remove();
			this.bar = null;
		}

		_ask(reason) {
			clearTimeout(this.timer);
			if (!this.pending || this.bar) return;
			const chatId = this.pending.chatId;
			this.bar = new CC.Callout({
				message: `${reason} Add the saved conversation to a new private chat?`,
				actionLabel: 'Add it to a new chat',
				icon: 'history',
				role: 'alert',
				className: 'z-resume',
				onAction: async () => {
					await CC.store.setPending({ mode: 'insert', chatId, site: CC.site.id });
					location.href = new URL(CC.site.privateChatPath, location.origin).href;
				},
				onClose: () => this._done()
			});
			this.bar.show();
		}

		async _insert(p) {
			const chat = await CC.store.getChat(p.chatId).catch(() => null);
			await CC.store.clearPending().catch(() => {});
			if (!chat) return CC.toast('That saved chat could not be found.');
			const end = Date.now() + COMPOSER_MS;
			while (!CC.layer.composer() && Date.now() < end) await new Promise((r) => setTimeout(r, 300));
			// Never drop a private conversation into a normal (history-keeping) chat.
			const until = Date.now() + 5000;
			while (!CC.site.isTemporary() && Date.now() < until) await new Promise((r) => setTimeout(r, 300));
			if (!CC.site.isTemporary()) return CC.toast('This is not a private chat, so Zen did not add your saved conversation. Start a private chat and try again.', 8000);
			const prompt = CC.compose.continuePrompt(chat, undefined, CC.siteOf(chat).name);
			const result = await CC.insert.intoWithToast(prompt, `"${chat.title}" as context`);
			if (result === 'inserted') CC.toast('Your saved chat is in the message box. Read it, then press Enter to send.', 7000);
		}
	}

	CC.resume = new Resume();
})();
