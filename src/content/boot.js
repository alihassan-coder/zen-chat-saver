(() => {
	'use strict';

	// Shared startup, identical on every site: wires the page bridge to the adapter (CC.site),
	// the library saver (CC.incognito), the draft counter and the context warnings.
	// Site-only page decorations hang off the optional CC.site.ui hooks.
	const CC = (globalThis.Zen = globalThis.Zen || {});
	if (CC.__started) return;
	CC.__started = true;

	const site = CC.site;
	CC.state = { tokens: null, model: null, chat: null }; // read by the Zen panel; chat = the open conversation, parsed

	/** Resolve when `selector` appears (MutationObserver, not polling); null on timeout. */
	CC.waitForElement = (selector, timeoutMs) =>
		new Promise((resolve) => {
			const found = document.querySelector(selector);
			if (found) return resolve(found);
			let timer;
			const observer = new MutationObserver(() => {
				const el = document.querySelector(selector);
				if (!el) return;
				clearTimeout(timer);
				observer.disconnect();
				resolve(el);
			});
			observer.observe(document.body, { childList: true, subtree: true });
			if (timeoutMs) {
				timer = setTimeout(() => {
					observer.disconnect();
					resolve(null);
				}, timeoutMs);
			}
		});

	CC.layer.start();
	CC.hud.init();

	let settings = { ...CC.store.DEFAULT_SETTINGS };
	let currentId = null;
	const warned = new Set(); // `${chatId}:${level}` context warnings already shown
	const bridgeReady = CC.bridge.connect();

	// ---- settings ----
	function applySettings() {
		CC.draft?.setEnabled(settings.showDraft);
		renderContext();
		CC.banner.setEnabled(settings.sharedWarning);
		CC.quote.setEnabled(settings.quoteButton);
		CC.expand.setEnabled(settings.expandSnippets);
		if (CC.draft) CC.draft.rescue = settings.draftRescue;
		site.ui?.applySettings(settings);
	}
	CC.store.getSettings().then((s) => {
		settings = s;
		applySettings();
		if (s.retentionDays) CC.store.pruneOld(s.retentionDays).catch(() => {});
		// First run only: say where Zen is. The Guide tab then opens by itself the first time you click.
		if (!s.tourSeen) {
			CC.toast('Zen is ready. Click the round button at the bottom right, or press Alt+C, to see everything it can do.', 9000);
		}
	});
	CC.store.onChange(async () => {
		settings = await CC.store.getSettings();
		applySettings();
	});

	// ---- conversation data ----
	// The page URL has no chat id on a brand-new incognito / temporary chat, so fall back to the id learned from the stream.
	const activeId = () => currentId || CC.incognito.current?.conversationId || null;

	async function refreshConversation() {
		await bridgeReady;
		const id = activeId();
		if (!id) return site.ui?.onMetrics(null);
		try {
			await site.fetchConversation(id); // the bridge answers with a cc:conversation event
		} catch {
			/* offline, signed out, or a chat the site no longer serves */
		}
	}

	// "How full is this chat?" in the status pill and on the Zen button's ring, on every site.
	function renderContext() {
		const tokens = CC.state.tokens;
		if (typeof tokens !== 'number' || !settings.showTokens) {
			CC.hud.set('context', null);
			CC.incognito.setProgress?.(null);
			return;
		}
		const limit = site.contextLimit(CC.state.model);
		const pct = Math.min(100, (tokens / limit) * 100);
		const tone = pct >= 90 ? 'danger' : pct >= 75 ? 'warn' : '';
		const n = CC.compactNumber(tokens);
		CC.hud.set('context', {
			order: 10,
			ring: pct,
			text: `Chat ${pct < 1 ? '<1' : Math.round(pct)}%`,
			tone,
			title: `This chat: ~${tokens.toLocaleString()} tokens, about ${Math.round(pct)}% of the ${Math.round(limit / 1000)}k context window`,
			detail: {
				label: 'This chat',
				value: `~${tokens.toLocaleString()} of ${Math.round(limit / 1000)}k tokens`,
				pct,
				tone,
				note: pct >= 75 ? 'Getting long: a fresh chat with a handoff summary keeps answers sharp.' : 'Estimate from a generic tokenizer; system prompt not included.'
			}
		});
		CC.incognito.setProgress?.(pct);
	}

	function warnIfLong(tokens) {
		const id = activeId();
		if (!settings.usageAlerts || !id) return;
		const pct = (tokens / site.contextLimit(CC.state.model)) * 100;
		const level = pct >= 90 ? 90 : pct >= 70 ? 70 : 0;
		const key = `${id}:${level}`;
		if (!level || warned.has(key)) return;
		for (const l of [70, 90]) if (l <= level) warned.add(`${id}:${l}`);
		CC.toast(`This chat is about ${Math.round(pct)}% of the context window. Consider a fresh chat with a handoff summary.`, 7000);
	}

	// One gentle reminder per chat once it has this many messages (0 = off).
	function nudgeIfLong(count) {
		const limit = settings.messageNudge;
		const id = activeId();
		const key = `${id}:count`;
		if (!limit || !id || count < limit || warned.has(key)) return;
		warned.add(key);
		CC.toast(`This chat has ${count} messages. Long chats get slower and forget details; consider a fresh chat with a handoff summary.`, 8000);
	}

	function onConversation({ orgId, conversationId, data }) {
		site.noteOrg(orgId);
		const chat = data ? site.parseChat(data) : null;
		if (!chat || !conversationId) return; // an error reply or an unreadable payload is not a conversation
		CC.resume.onConversation(conversationId);
		// Only the chat you are looking at may become "current" (what Save acts on). On a brand-new private chat
		// the URL has no id yet, so accept only the id the stream just told us about, never a stray prefetch.
		const isCurrent = conversationId === currentId || (!currentId && conversationId === CC.incognito.current?.conversationId);
		if (isCurrent) CC.incognito.noteSession({ conversationId, title: chat.title, isTemporary: chat.temporary });
		CC.incognito.onConversationData({ conversationId, chat });
		if (conversationId !== activeId()) return;
		CC.state.chat = chat;
		const m = site.metrics(data);
		CC.state.tokens = m.tokens;
		CC.state.model = m.model;
		renderContext();
		site.ui?.onMetrics(m);
		warnIfLong(m.tokens);
		nudgeIfLong(m.count || 0);
	}

	let refreshTimer = null;
	bridgeReady.then((ok) => CC.diag?.note('bridge', ok ? 'connected' : 'not connected'));
	CC.bridge.on('cc:generation_start', (p = {}) => {
		CC.diag?.note('send', 'seen');
		site.noteOrg(p.orgId); // the completion request carries the organisation id Save needs
		// ChatGPT says whether the chat is temporary; Claude does not, so read it from the page.
		CC.incognito.noteSession({ ...p, isTemporary: p.temporary ?? CC.incognito.isIncognito() });
		site.ui?.onGenerationStart();
	});
	CC.bridge.on('cc:generation_end', (p) => {
		CC.incognito.onGenerationEnd(p);
		if (site.refreshAfterGeneration) {
			clearTimeout(refreshTimer);
			refreshTimer = setTimeout(refreshConversation, 1500);
		}
	});
	CC.bridge.on('cc:conversation', (p) => {
		CC.diag?.note('conversation', p?.data ? 'received' : 'empty');
		onConversation(p);
	});
	CC.bridge.on('cc:turn', (p) => {
		CC.diag?.note('turn', 'seen');
		CC.incognito.onTurn(p);
	});
	CC.bridge.on('cc:conversation_missing', (p) => CC.resume.onMissing(p?.conversationId));
	CC.bridge.on('cc:message_limit', (raw) => site.ui?.onMessageLimit?.(raw));

	// ---- startup + navigation ----
	CC.draft?.init();
	CC.incognito.init();
	CC.banner.init();
	CC.quote.init();
	CC.expand.init();
	CC.resume.init();

	// Alt+C opens or closes the Zen panel. Keyboard-opened UI appears instantly: no animation to wait for.
	const onAltC = (e) => {
		if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyC') { // code, not key: on a Mac Alt+C types a different character
			e.preventDefault();
			e.stopPropagation();
			CC.incognito.panel.toggle({ instant: true });
		}
	};
	document.addEventListener('keydown', onAltC);
	CC.layer.root.addEventListener('keydown', onAltC); // also from inside Zen's own search boxes

	// Panic hide: Ctrl+Shift+H blurs the whole page and hides Zen; press again to show.
	CC.panic = (on) => {
		const next = typeof on === 'boolean' ? on : !document.documentElement.classList.contains('cc-panic');
		document.documentElement.classList.toggle('cc-panic', next);
		CC.layer.host?.toggleAttribute('data-panic', next);
		if (next) CC.incognito.panel.close({ instant: true });
	};
	document.addEventListener(
		'keydown',
		(e) => {
			if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
				e.preventDefault();
				CC.panic();
			}
		},
		true
	);
	site.ui?.init({ refreshConversation });

	function onUrlChange() {
		currentId = site.conversationIdFromPath(location.pathname);
		CC.state.chat = null;
		if (!currentId) {
			CC.state.tokens = null;
			CC.state.model = null;
		}
		renderContext();
		site.ui?.onUrlChange(currentId);
		CC.banner.refresh();
		if (currentId && site.fetchOnNavigate) refreshConversation();
	}
	let lastPath = location.pathname;
	const navigated = () => {
		if (location.pathname === lastPath) return;
		lastPath = location.pathname;
		onUrlChange();
	};
	window.addEventListener('cc:urlchange', navigated);
	window.addEventListener('popstate', navigated);
	onUrlChange();

	setInterval(() => {
		site.ui?.tick();
		CC.draft?.refresh();
		CC.banner.refresh();
	}, 1000);
})();
