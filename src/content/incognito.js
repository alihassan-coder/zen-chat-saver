(() => {
	'use strict';

	const CC = (globalThis.Zen = globalThis.Zen || {});
	const SYNC_DELAY_MS = 900;
	// Site-specific parsing lives in sites/<site>/adapter.js (CC.site.parseChat).

	const POLL_MS = 20000;

	// Cheap fingerprint of a saved chat: changes whenever a message is added or edited.
	function signature(chat) {
		const last = chat.messages[chat.messages.length - 1];
		return `${chat.messages.length}:${last ? last.text.length : 0}:${last ? last.text.slice(-32) : ''}`;
	}

	class IncognitoManager {
		constructor() {
			this.current = null; // { orgId, conversationId, title }
			this.saved = false; // is `current` in the local library?
			this.savedCount = 0;
			this.lastPath = null;
			this.sigs = new Map(); // conversationId -> last persisted signature
			this.syncTimer = null;
			this.pollMs = POLL_MS;
			this.settings = { ...CC.store.DEFAULT_SETTINGS };
			this.bar = null;
			this.saveBtn = null;
			this.fab = null;
			this.panel = null;
			this.dialog = null;
			this._scanScheduled = false;
			this._nextTemporary = false;
			this._temporaryIds = new Set(); // conversation ids known to be incognito / temporary
			this._seq = 0; // orders fetches so an older response never overwrites a newer one
			this._appliedSeq = new Map(); // conversationId -> seq of the newest persisted copy
			this._chain = Promise.resolve(); // saves run one at a time
			this._turns = new Map(); // conversationId -> [{ role, text, at, files }]: memory only, never written unless you save
		}

		init() {
			this.lastPath = location.pathname;
			this._buildBar();
			this._buildDialog();

			new MutationObserver(() => this._scheduleScan()).observe(document.body, { childList: true, subtree: true });
			const onNav = () => {
				this._handleNavigation();
				this._scheduleScan();
			};
			window.addEventListener('cc:urlchange', onNav);
			window.addEventListener('popstate', onNav);

			document.addEventListener('keydown', (e) => {
				if (e.key === 'Escape') {
					this._closeDialog();
					this.panel.close();
				}
				// Ctrl/Cmd + Shift + S saves the open incognito chat.
				if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's' && this._saveVisible()) {
					e.preventDefault();
					this._onSaveClick();
				}
			});
			document.addEventListener('pointerdown', (e) => {
				if (!this.panel.isOpen()) return;
				const path = e.composedPath();
				if (!path.includes(this.bar) && !path.includes(this.panel.root)) this.panel.close();
			});
			CC.layer.onLayout((g) => this._placeDock(g));
			// Last-chance sync when the tab is hidden or closed.
			document.addEventListener('visibilitychange', () => {
				if (document.hidden) this._syncIfSaved();
			});
			window.addEventListener('pagehide', () => this._syncIfSaved());

			CC.store.getSettings().then((s) => {
				this.settings = s;
				this._scan();
			});
			CC.store.onChange(async () => {
				this.settings = await CC.store.getSettings();
				this._refreshSavedState();
				this._scan();
			});

			this.lastPath = null; // so the first call below reads the chat id from the URL we were opened on
			this._handleNavigation();
			this._scan();
			this._schedulePoll();
		}

		// Called for completions and conversation payloads (see main.js).
		noteSession({ conversationId, title, isTemporary } = {}) {
			if (!conversationId) {
				this._nextTemporary = !!isTemporary; // the id arrives with a later event
				return;
			}
			if (isTemporary || this._nextTemporary) this._temporaryIds.add(conversationId);
			this._nextTemporary = false;
			const changed = this.current?.conversationId !== conversationId;
			this.current = {
				conversationId,
				title: title || (changed ? null : this.current?.title) || null
			};
			if (changed) this._refreshSavedState();
			else this._renderSave();
		}

		/**
		 * One finished turn seen on the wire (your prompt and the streamed reply). Kept in memory so a chat
		 * can still be saved when the site will not serve it again; nothing here touches storage.
		 */
		onTurn({ conversationId, orgId, prompt, reply, files, at } = {}) {
			if (!conversationId) return;
			CC.site.noteOrg?.(orgId);
			const list = this._turns.get(conversationId) || [];
			if (prompt || files?.length) list.push({ role: 'user', text: String(prompt || '').trim(), at: at || Date.now(), files: files || [] });
			if (reply) list.push({ role: 'assistant', text: String(reply).trim(), at: Date.now(), files: [] });
			this._turns.set(conversationId, list.slice(-400));
			this.noteSession({ conversationId });
		}

		/** The messages drawn on the page right now (empty when the site's layout is not recognised). */
		_onScreen() {
			try {
				return CC.site.scrapeChat?.()?.messages || [];
			} catch {
				return [];
			}
		}

		/** The chat as Zen saw it go by, for when the site will not hand it over. */
		_localChat(id) {
			let messages = (this._turns.get(id) || []).filter((m) => m.text || m.files.length);
			// The chat on screen: the page itself is a third copy, and often the most complete one.
			if (id === this.current?.conversationId) {
				const shown = this._onScreen();
				if (shown.length > messages.length) messages = shown;
			}
			if (!messages.length) return null;
			const first = messages.find((m) => m.role === 'user');
			const title = this.current?.conversationId === id && this.current.title ? this.current.title : (first?.text || '').replace(/\s+/g, ' ').slice(0, 60) || CC.site.defaultTitle;
			const org = CC.site.org?.() || null;
			const url = CC.site.chatUrl ? CC.site.chatUrl(id) : null;
			return { id, orgId: org, url, site: CC.site.id, title, model: null, temporary: true, messages };
		}

		// The page may not carry the conversation id in its URL for new temporary
		// chats, so only reset when the path actually changes.
		_handleNavigation() {
			const path = location.pathname;
			if (path === this.lastPath) return;
			this.lastPath = path;
			this._closeDialog(); // a Save dialog for the chat you just left must not stay open
			const id = CC.site.conversationIdFromPath(path);
			if (id) {
				if (this.current?.conversationId !== id) {
					this.current = { conversationId: id, title: null };
				}
			} else {
				this.current = null;
			}
			this._refreshSavedState();
		}

		// ---- keeping a saved chat in sync: four independent paths ------------------------
		// 1) a reply finished streaming  2) the page loaded the conversation  3) periodic
		// check  4) tab hidden / closed.  Any one of them is enough; duplicates are skipped
		// by comparing signatures.

		// Only chats already in the library, or (with auto-save) chats KNOWN to be incognito / temporary.
		// The decision is per conversation id, never "whatever page is open right now", so a normal
		// chat can never be written to the library by accident.
		async _shouldTrack(conversationId) {
			if (!conversationId) return false;
			if (await CC.store.has(conversationId)) return true;
			return this.settings.autoSave && this._temporaryIds.has(conversationId);
		}

		async onGenerationEnd({ conversationId } = {}) {
			const id = conversationId || this.current?.conversationId;
			if (!id) return;
			this.noteSession({ conversationId: id });
			if (!(await this._shouldTrack(id))) return;
			clearTimeout(this.syncTimer);
			this.syncTimer = setTimeout(() => this._sync({ announce: false, keepTitle: true }), SYNC_DELAY_MS);
		}

		// The page fetched the whole conversation itself: use that payload, no extra request.
		async onConversationData({ conversationId, chat } = {}) {
			const seq = ++this._seq;
			if (chat?.temporary) this._temporaryIds.add(conversationId);
			if (!chat || !(await this._shouldTrack(conversationId))) return;
			if (chat.messages.length) await this._persist(chat, { keepTitle: true, seq });
		}

		_schedulePoll() {
			setTimeout(async () => {
				try {
					if (!document.hidden) await this._syncIfSaved();
				} finally {
					this._schedulePoll();
				}
			}, this.pollMs);
		}

		async _syncIfSaved() {
			const id = this.current?.conversationId;
			if (id && (await this._shouldTrack(id))) await this._sync({ announce: false, keepTitle: true });
		}

		// --- temporary / incognito detection ---
		isIncognito() {
			if (this.current && this._temporaryIds.has(this.current.conversationId)) return true;
			return CC.site.isTemporary();
		}

		getState() {
			return {
				incognito: this.isIncognito(),
				conversationId: this.current?.conversationId || null,
				saved: this.saved,
				count: this.savedCount
			};
		}

		_saveVisible() {
			return this.shown && !this.saveBtn.classList.contains('z-hidden');
		}

		_scheduleScan() {
			if (this._scanScheduled) return;
			this._scanScheduled = true;
			// Cheap while the dock is showing; relaxed otherwise so streaming replies don't cause rescans.
			const delay = this.shown ? 400 : 1500;
			setTimeout(() => {
				this._scanScheduled = false;
				this._scan();
			}, delay);
		}

		// The dock is fixed to the viewport, so it never depends on Claude's layout.
		_scan() {
			const incognito = this.isIncognito();
			const chipChanged = this.saveBtn.classList.contains('z-hidden') === incognito;
			this.saveBtn.classList.toggle('z-hidden', !incognito);
			const show = incognito || this.settings.dockEverywhere;
			if (show && !this.shown) {
				this.shown = true;
				CC.layer.enter(this.bar);
				this._refreshSavedState();
			} else if (!show && this.shown) {
				this.shown = false;
				this.panel.close({ instant: true });
				CC.layer.leave(this.bar, { ms: 150 });
			}
			if (chipChanged) CC.layer.schedule();
			if (incognito && !this.current?.conversationId) this._renderSave(); // messages may have appeared before any id
		}

		// --- save / sync ---
		// Saves are queued so two overlapping syncs cannot interleave, and a result that is older than
		// one already stored (its fetch started earlier) is dropped.
		_persist(chat, opts = {}) {
			const run = () => this._persistNow(chat, opts);
			const next = this._chain.then(run, run);
			this._chain = next.catch(() => {});
			return next;
		}

		async _persistNow(chat, { keepTitle = true, announce = false, seq = ++this._seq } = {}) {
			if (seq < (this._appliedSeq.get(chat.id) || 0)) return null;
			const sig = signature(chat);
			if (this.sigs.get(chat.id) === sig && !announce) return null;
			const saved = await CC.store.putChat(chat, { keepTitle, auto: !announce });
			if (!saved) return null; // the user deleted this chat; only an explicit save brings it back
			this.sigs.set(chat.id, sig);
			this._appliedSeq.set(chat.id, seq);
			if (chat.id === this.current?.conversationId) {
				this.saved = true;
				this.savedCount = saved.messages.length;
				this._renderSave();
			}
			return saved;
		}

		async _sync({ announce, keepTitle, title, id: forId } = {}) {
			const id = forId || this.current?.conversationId;
			if (!id) return null;
			const seq = ++this._seq;
			try {
				let chat = null;
				try {
					if (id.startsWith('local-')) throw new Error('no site id for this chat');
					chat = CC.site.parseChat(await CC.site.fetchConversation(id));
					if (chat && chat.id !== id) chat = null;
					CC.diag?.note('fetch', chat ? 'ok' : 'unreadable');
				} catch (e) {
					CC.diag?.note('fetch', e?.message || 'failed');
				}
				// The site would not hand the chat over (or sent less than Zen saw): use what Zen saw go by.
				const local = this._localChat(id);
				if (local && (!chat || chat.messages.length < local.messages.length)) chat = { ...(chat || {}), ...local, title: chat?.title && !/^(Incognito|Temporary) chat$/.test(chat.title) ? chat.title : local.title };
				if (!chat) {
					CC.diag?.note('save', 'nothing to read');
					if (announce) this._toast('Zen could not read this chat yet. Wait for the reply to finish, then press Save again.');
					return null;
				}
				if (!chat.messages.length) {
					if (announce) this._toast('Nothing to save yet - send a message first');
					return null;
				}
				if (title) chat.title = title;
				if (announce || title) this._temporaryIds.add(id); // explicitly saved by the user
				const saved = await this._persist(chat, { keepTitle: keepTitle && !title, announce: announce || !!title, seq });
				if (announce && saved) this._toast(`Saved · ${saved.messages.length} messages`);
				return saved;
			} catch (e) {
				CC.diag?.note('save', e?.message || 'failed');
				if (announce) this._toast(`Save failed: ${e?.message || 'unknown error'}. Please try again.`);
				return null;
			}
		}

		async _refreshSavedState() {
			const id = this.current?.conversationId;
			let meta = null;
			if (id) {
				meta = (await CC.store.getIndex().catch(() => [])).find((m) => m.id === id) || null;
				if (!meta) {
					const full = await CC.store.getChat(id).catch(() => null); // the index can briefly miss an entry
					if (full) meta = { count: full.messages.length };
				}
			}
			this.saved = !!meta;
			this.savedCount = meta?.count || 0;
			this._renderSave();
		}

		_renderSave() {
			if (!this.saveBtn) return;
			const ready = !!this.current?.conversationId || this._onScreen().length > 0;
			this.saveBtn.disabled = !ready;
			this.saveBtn.classList.toggle('z-chip--done', this.saved);
			this.saveLabel.textContent = this.saved ? `Saved · ${this.savedCount}` : 'Save';
			// Swap the icon only when the state flips, so the check draws in once, not on every count update.
			if (this.saveIcon.dataset.state !== String(this.saved)) {
				this.saveIcon.dataset.state = String(this.saved);
				this.saveIcon.replaceChildren(CC.icons.svg(this.saved ? 'check' : 'save', 14));
			}
			CC.layer.schedule(); // the chip changed width
			const hint = ' (Ctrl+Shift+S)';
			this.saveBtn.title = !ready
				? 'Send a message first, then you can save this chat'
				: this.saved
					? `Saved on this device and kept up to date. Click to refresh now${hint}`
					: `Save this chat on this device${hint}`;
		}

		async _onSaveClick() {
			if (!this.current?.conversationId) {
				// No id from the site, but the chat is right there on screen: save it under a local id.
				if (!this._onScreen().length) return this._toast('Send a message first, then save the chat.');
				this.current = { conversationId: `local-${Date.now().toString(36)}`, title: null };
				this._temporaryIds.add(this.current.conversationId);
			}
			if (this.saved) {
				const s = await this._sync({ announce: false, keepTitle: true });
				this._toast(s ? `Updated · ${s.messages.length} messages` : 'Already up to date');
				return;
			}
			this._openDialog();
		}

		// --- UI ---
		_buildBar() {
			this.shown = false;
			this.bar = el('div', 'z-ui z-dock z-pop z-hidden');
			this.bar.setAttribute('role', 'group');
			this.bar.setAttribute('aria-label', 'Zen');

			// Only in incognito / temporary chats: the one thing you came here to do.
			this.saveBtn = el('button', 'z-chip z-hidden');
			this.saveBtn.type = 'button';
			this.saveIcon = el('span');
			this.saveLabel = el('span', null, 'Save');
			this.saveBtn.append(this.saveIcon, this.saveLabel);
			this.saveBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				this._onSaveClick();
			});

			this.fab = el('button', 'z-fab');
			this.fab.type = 'button';
			this.fab.title = 'Zen (Alt+C): context, snippets, saved chats';
			this.fab.setAttribute('aria-label', 'Open Zen');
			this.fab.setAttribute('aria-haspopup', 'dialog');
			this.fab.setAttribute('aria-expanded', 'false');
			// A thin ring around the button shows how full this chat is, at a glance.
			const NS = 'http://www.w3.org/2000/svg';
			const ring = document.createElementNS(NS, 'svg');
			ring.setAttribute('class', 'z-fab__ring');
			ring.setAttribute('viewBox', '0 0 40 40');
			ring.setAttribute('aria-hidden', 'true');
			this.ringFill = document.createElementNS(NS, 'circle');
			for (const [k, v] of Object.entries({ cx: 20, cy: 20, r: 18.6, class: 'z-fab__fill' })) this.ringFill.setAttribute(k, v);
			this.ringC = 2 * Math.PI * 18.6;
			this.ringFill.setAttribute('stroke-dasharray', String(this.ringC));
			this.ringFill.setAttribute('stroke-dashoffset', String(this.ringC));
			this.ringFill.setAttribute('data-empty', '');
			ring.append(this.ringFill);
			this.fab.append(ring, CC.icons.enso(22));
			this.fab.addEventListener('click', (e) => {
				e.stopPropagation();
				this.panel.toggle({ instant: e.detail === 0 }); // Enter/Space on the button: no animation
			});

			this.panel = new CC.ZenPanel({
				onToggle: (open) => this.fab.setAttribute('aria-expanded', String(open)),
				getState: () => this.getState(),
				anchor: () => (this.shown ? this.fab.getBoundingClientRect() : null),
				onSave: () => {
					this.panel.close({ instant: true });
					this._onSaveClick();
				}
			});

			this.bar.append(this.saveBtn, this.fab);
			CC.layer.mount(this.bar);
			this._renderSave();
		}

		/** Show how full the chat is on the button's ring (null hides it). */
		setProgress(pct) {
			if (!this.ringFill) return;
			const p = typeof pct === 'number' ? Math.max(0, Math.min(100, pct)) : 0;
			this.ringFill.setAttribute('stroke-dashoffset', String(this.ringC * (1 - p / 100)));
			this.ringFill.toggleAttribute('data-empty', p < 0.5);
			this.fab.dataset.tone = p >= 90 ? 'danger' : p >= 75 ? 'warn' : '';
			this.fab.setAttribute('aria-label', typeof pct === 'number' ? `Open Zen (this chat is ${Math.round(p)}% full)` : 'Open Zen');
		}

		/**
		 * Where the dock goes, measured every time the page moves:
		 *  1. beside the message box, if there is room to its right (Zen sits with your writing);
		 *  2. otherwise the bottom-right corner, lifted above the message box and the status pill if they
		 *     reach that corner, and stepped up past any of the site's own buttons living there.
		 */
		_placeDock(g) {
			if (!this.shown || !this.bar) return;
			const gap = 12;
			const card = g.card;
			this.bar.removeAttribute('data-row');
			this.bar.removeAttribute('data-beside');
			let w = this.bar.offsetWidth;
			let h = this.bar.offsetHeight;
			let x;
			let y;
			if (card && g.vw - card.right - gap * 2 >= w && card.bottom <= g.vh) {
				this.bar.setAttribute('data-beside', '');
				this.bar.style.alignItems = 'flex-start';
				x = card.right + gap;
				y = card.bottom - h;
			} else {
				this.bar.setAttribute('data-row', '');
				this.bar.style.alignItems = '';
				w = this.bar.offsetWidth;
				h = this.bar.offsetHeight;
				x = g.vw - w - 18;
				y = g.vh - h - 18;
				if (card && x < card.right + 4 && y + h > card.top - 4) y = card.top - h - 12 - CC.hud.reserved();
				// Step past the site's own buttons in that corner (help, scroll-to-bottom, ...).
				for (let i = 0; i < 6; i++) {
					const blocked = [
						[x + w - 20, y + h / 2],
						[x + 12, y + h / 2]
					].some(([px, py]) => CC.layer.siteControlAt(px, py));
					if (!blocked) break;
					y -= 44;
				}
			}
			y = Math.max(8, Math.min(g.vh - h - 8, y));
			x = Math.max(8, Math.min(g.vw - w - 8, x));
			this.bar.style.left = `${Math.round(x)}px`;
			this.bar.style.top = `${Math.round(y)}px`;
			this.panel.place();
		}

		_buildDialog() {
			const overlay = el('div', 'z-ui z-overlay z-hidden');
			const box = el('div', 'z-dialog');
			box.setAttribute('role', 'dialog');
			box.setAttribute('aria-modal', 'true');
			box.setAttribute('aria-labelledby', 'z-save-title');

			const heading = el('div', 'z-dialogTitle');
			heading.id = 'z-save-title';
			const mark = el('span', 'z-pMark');
			mark.append(CC.icons.enso(18));
			heading.append(mark, el('span', null, 'Save this chat'));
			const hint = el('div', 'z-dialogHint', 'Stored only in this browser. New messages are added to it automatically.');
			const input = el('input', 'z-input');
			input.type = 'text';
			input.maxLength = 120;
			input.placeholder = 'Chat title';
			input.setAttribute('aria-label', 'Chat title');

			const actions = el('div', 'z-dialogActions');
			const cancel = el('button', 'z-btn z-btn--ghost', 'Cancel');
			cancel.type = 'button';
			const ok = el('button', 'z-btn z-btn--primary', 'Save');
			ok.type = 'button';
			actions.append(cancel, ok);

			box.append(heading, hint, input, actions);
			overlay.appendChild(box);
			CC.layer.mount(overlay);

			const submit = async () => {
				if (ok.disabled) return;
				ok.disabled = true;
				ok.textContent = 'Saving…';
				const title = input.value.trim() || CC.site.defaultTitle;
				const saved = await this._sync({ announce: true, title, id: this._dialogId });
				ok.disabled = false;
				ok.textContent = 'Save';
				if (saved) this._closeDialog();
			};
			ok.addEventListener('click', submit);
			cancel.addEventListener('click', () => this._closeDialog());
			overlay.addEventListener('pointerdown', (e) => {
				if (e.composedPath()[0] === overlay) this._closeDialog();
			});
			box.addEventListener('keydown', (e) => {
				if (e.key === 'Enter' && e.composedPath()[0] === input) {
					e.preventDefault();
					submit();
				} else if (e.key === 'Escape') {
					e.preventDefault();
					this._closeDialog();
				} else if (e.key === 'Tab') {
					// keep focus inside the dialog
					const stops = [input, cancel, ok];
					const at = stops.indexOf(e.composedPath()[0]);
					e.preventDefault();
					stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
				}
			});
			this.dialog = { overlay, input };
		}

		async _openDialog() {
			// Open at once with the best title we already have; a better one from the site fills in only if
			// it arrives before you start typing. (Waiting for the site first made Save feel broken.)
			const cur = this.current;
			const id = cur.conversationId;
			const known = cur?.title || this._localChat(id)?.title || CC.site.defaultTitle;
			const input = this.dialog.input;
			input.value = known;
			this._dialogId = id; // the title you type belongs to THIS chat, even if the page moves on
			this._returnFocus = document.activeElement;
			CC.layer.enter(this.dialog.overlay);
			input.focus();
			input.select();
			if (cur?.title) return;
			let typed = false;
			input.addEventListener('input', () => (typed = true), { once: true });
			try {
				const better = CC.site.parseChat(await CC.site.fetchConversation(id))?.title;
				if (better && !typed && this._dialogId === id && input.value === known) {
					input.value = better;
					input.select();
				}
			} catch {
				/* keep the title we have */
			}
		}

		_closeDialog() {
			if (!this.dialog || this.dialog.overlay.classList.contains('z-hidden') || this.dialog.overlay.getAttribute('data-state') === 'leaving') return;
			CC.layer.leave(this.dialog.overlay, { ms: 150 });
			this._returnFocus?.focus?.({ preventScroll: true });
			this._returnFocus = null;
		}

		_toast(message) {
			CC.toast(message);
		}
	}

	function el(tag, className, text) {
		const node = document.createElement(tag);
		if (className) node.className = className;
		if (text != null) node.textContent = text;
		return node;
	}

	CC.incognito = new IncognitoManager();
})();
