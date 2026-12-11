(() => {
	'use strict';

	// The Zen panel: one calm place for everything, opened from the Zen button (or Alt+C).
	// It lives in Zen's own layer (content/layer.js) and is placed next to the button by measurement.
	// Keyboard: Alt+C opens/closes (no animation for keyboard-opened UI), / jumps to search, arrow keys move
	// through lists, Enter runs the highlighted item, Esc closes.
	const CC = (globalThis.Zen = globalThis.Zen || {});

	function el(tag, className, text) {
		const n = document.createElement(tag);
		if (className) n.className = className;
		if (text != null) n.textContent = text;
		return n;
	}

	function button(label, className, onClick) {
		const b = el('button', className, label);
		b.type = 'button';
		b.addEventListener('click', onClick);
		return b;
	}

	const expand = (body, values) => CC.compose.expandSnippet(body, values);
	const variablesOf = (body) => CC.compose.variablesOf(body);
	const oneLine = (t, n = 80) => (t || '').replace(/\s+/g, ' ').trim().slice(0, n);

	const TABS = [
		['now', 'Now'],
		['insert', 'Insert'],
		['saved', 'Saved'],
		['guide', 'Guide']
	];

	class ZenPanel {
		constructor({ getState, onSave, onToggle, anchor }) {
			this.getState = getState;
			this.onToggle = onToggle || (() => {});
			this.onSave = onSave;
			this.anchor = anchor || (() => null); // the rect the panel opens from (the Zen button)
			this.tab = 'now';
			this.filter = { insert: '', saved: '' };
			this.root = el('div', 'z-ui z-panel z-pop z-hidden');
			this.root.setAttribute('role', 'dialog');
			this.root.setAttribute('aria-label', 'Zen');
			this.root.tabIndex = -1;
			this.root.addEventListener('keydown', (e) => this._onKey(e));
			CC.layer.mount(this.root);
			CC.layer.onLayout(() => this.place());
			CC.store.onChange(() => {
				if (this.isOpen() && !this.filling) this.render();
			});
		}

		isOpen() {
			return !this.root.classList.contains('z-hidden') && this.root.getAttribute('data-state') !== 'leaving';
		}

		toggle(opts) {
			if (this.isOpen()) this.close(opts);
			else this.open(undefined, opts);
		}

		async open(tab, { instant = false } = {}) {
			const settings = await CC.store.getSettings();
			if (tab) this.tab = tab;
			else if (!settings.tourSeen) {
				this.tab = 'guide'; // first time: show what Zen can do
				CC.store.setSettings({ tourSeen: true });
			}
			await this.render();
			this._returnFocus = CC.layer.owns(document.activeElement) ? null : document.activeElement;
			CC.layer.enter(this.root, { instant });
			this.place();
			this._syncTabs(true);
			this.onToggle(true);
			this.root.focus({ preventScroll: true }); // keyboard users land in the panel; no focus ring on it
		}

		close({ instant = false } = {}) {
			const wasOpen = this.isOpen();
			this.filling = false;
			this.filter = { insert: '', saved: '' }; // a fresh search box each time
			CC.layer.leave(this.root, { instant, ms: 150 });
			if (wasOpen) {
				this.onToggle(false);
				// Hand focus back to where it was (usually the message box), so you can keep typing.
				if (CC.layer.owns(document.activeElement) || document.activeElement === CC.layer.host) this._returnFocus?.focus?.({ preventScroll: true });
			}
		}

		/** Open above the Zen button, right edges aligned, always inside the screen. */
		place() {
			if (this.root.classList.contains('z-hidden')) return;
			const a = this.anchor();
			const g = CC.layer.geometry;
			const w = this.root.offsetWidth;
			const h = this.root.offsetHeight;
			if (!a) {
				this.root.style.left = `${g.vw - w - 16}px`;
				this.root.style.top = `${Math.max(8, g.vh - h - 80)}px`;
				return;
			}
			// Natural height first, then the best of: above the button, below it, or (short screens) beside it,
			// shrinking the scrollable body when needed. The panel never covers its own button.
			const MIN = 300;
			this.root.style.maxHeight = '';
			const natural = this.root.offsetHeight || h;
			const above = a.top - 22;
			const below = g.vh - a.bottom - 22;
			let left = Math.max(12, Math.min(g.vw - w - 12, a.right - w));
			let top;
			let origin;
			let max = null;
			if (natural <= above || (above >= MIN && above >= below)) {
				max = natural <= above ? null : above;
				top = a.top - 10 - Math.min(natural, above);
				origin = 'bottom right';
			} else if (natural <= below || below >= MIN) {
				max = natural <= below ? null : below;
				top = a.bottom + 10;
				origin = 'top right';
			} else {
				max = g.vh - 24;
				const hh = Math.min(natural, max);
				top = Math.max(12, Math.min(g.vh - hh - 12, a.bottom - hh));
				left = a.left - w - 10 >= 12 ? a.left - w - 10 : Math.min(g.vw - w - 12, a.right + 10);
				origin = left < a.left ? 'bottom right' : 'bottom left';
			}
			if (max != null) this.root.style.maxHeight = `${Math.round(max)}px`;
			this.root.style.left = `${Math.round(left)}px`;
			this.root.style.top = `${Math.round(Math.max(12, top))}px`;
			this.root.style.transformOrigin = origin;
		}

		// ---------- layout ----------
		/** Header + tabs are built once and kept, so the tab indicator can glide; only the body is swapped. */
		_shell() {
			if (this.bodyEl?.isConnected && this.tabsEl?.isConnected) return;
			const head = el('div', 'z-pHead');
			const mark = el('span', 'z-pMark');
			mark.append(CC.icons.enso(20));
			const title = el('div', 'z-pTitle');
			this.subtitle = el('span');
			title.append(el('b', null, 'Zen'), this.subtitle);
			head.append(mark, title, this._iconBtn('close', 'Close (Esc)', () => this.close()));

			const tabs = el('div', 'z-tabs');
			tabs.setAttribute('role', 'tablist');
			tabs.setAttribute('aria-label', 'Zen sections');
			for (const [id, label] of TABS) {
				const t = el('button', 'z-tab', label);
				t.type = 'button';
				t.dataset.tab = id;
				t.setAttribute('role', 'tab');
				t.addEventListener('click', () => this._switch(id));
				tabs.append(t);
			}
			this.tabsEl = tabs;
			this.bodyEl = el('div', 'z-pBody');
			this.bodyEl.setAttribute('role', 'tabpanel');
			this.root.replaceChildren(head, tabs, this.bodyEl);
		}

		async render({ glide = false } = {}) {
			this.filling = false;
			this._shell();
			const state = this.getState();
			const mode = state.incognito ? `${CC.site.temporaryName} chat` : state.conversationId ? 'normal chat' : 'new chat';
			this.subtitle.textContent = `${CC.site.name} · ${mode}`;
			for (const t of this.tabsEl.children) {
				const on = t.dataset.tab === this.tab;
				t.setAttribute('aria-selected', String(on));
				t.tabIndex = on ? 0 : -1;
			}
			const body = el('div', 'z-pBody');
			body.setAttribute('role', 'tabpanel');
			const fill = { now: this._now, insert: this._insertTab, saved: this._savedTab, guide: this._guide }[this.tab];
			await fill.call(this, body);
			// Keep the scroll position when the same tab re-renders (live updates), reset it on a tab switch.
			if (!glide && this.bodyEl.dataset.tab === this.tab) body.scrollTop = this.bodyEl.scrollTop;
			body.dataset.tab = this.tab;
			this.bodyEl.replaceWith(body);
			this.bodyEl = body;
			this._syncTabs(!glide);
			this.place();
		}

		async _switch(id) {
			if (id === this.tab) return;
			this.tab = id;
			await this.render({ glide: true });
			this.root.querySelector(`.z-tab[data-tab="${id}"]`)?.focus({ preventScroll: true });
		}

		/** Slide the segmented-control indicator under the selected tab. */
		_syncTabs(instant) {
			const tabs = this.tabsEl;
			const on = tabs?.querySelector('[aria-selected="true"]');
			if (!on || !tabs.isConnected) return;
			if (instant) tabs.setAttribute('data-instant', '');
			tabs.style.setProperty('--x', `${on.offsetLeft - 3}px`);
			tabs.style.setProperty('--w', `${on.offsetWidth}px`);
			if (instant) requestAnimationFrame(() => tabs.removeAttribute('data-instant'));
		}

		// ---------- tab: Now ----------
		async _now(body) {
			const state = this.getState();
			const [index, draft, locked, settings] = await Promise.all([CC.store.getIndex(), CC.store.getDraft(), CC.lock.isOpen().then((open) => !open), CC.store.getSettings()]);

			const sec = el('div', 'z-sec');
			sec.append(el('div', 'z-label', 'This chat'));
			const tokens = CC.state?.tokens;
			if (typeof tokens === 'number') {
				const limit = CC.site.contextLimit(CC.state?.model);
				const pct = Math.min(100, (tokens / limit) * 100);
				const tone = pct >= 90 ? 'danger' : pct >= 75 ? 'warn' : '';
				const meter = el('div', 'z-meter');
				const top = el('div', 'z-meterTop');
				top.append(el('b', null, `${pct < 1 ? '<1' : Math.round(pct)}%`), el('span', null, `~${tokens.toLocaleString()} of ${Math.round(limit / 1000)}k tokens`));
				const track = el('div', 'z-track');
				const fill = el('div', 'z-fill');
				fill.style.transform = `scaleX(${Math.max(0.015, pct / 100)})`;
				if (tone) fill.dataset.tone = tone;
				track.append(fill);
				meter.append(top, track);
				sec.append(meter);
				const hint = el('div', 'z-hint', pct >= 75 ? 'Getting long. A fresh chat with a handoff summary keeps answers sharp.' : 'Plenty of room. Long chats get slower and forget early details.');
				hint.style.marginTop = '8px';
				sec.append(hint);
				const row = el('div', 'z-row');
				row.append(
					button('Add handoff request', pct >= 75 ? 'z-btn z-btn--primary' : 'z-btn', () => this._insert(CC.compose.HANDOFF_PROMPT, 'handoff request')),
					button('Copy it', 'z-btn', async () => CC.toast((await this._copy(CC.compose.HANDOFF_PROMPT)) ? 'Handoff request copied' : 'Copy failed'))
				);
				sec.append(row);
			} else {
				sec.append(el('div', 'z-hint', 'Send a message and Zen shows how full this chat is.'));
			}
			body.append(sec);

			// quick actions
			const chat = CC.state?.chat;
			const lastA = CC.compose.lastMessage(chat, 'assistant');
			const quick = el('div', 'z-sec');
			quick.append(el('div', 'z-label', 'Quick actions'));
			const grid = el('div', 'z-grid');
			// Any open chat can be saved from here (a safety net if private-chat detection ever misses);
			// the Save chip next to the button stays for private chats only.
			if (state.conversationId) {
				const label = state.saved ? `Saved · ${state.count}` : state.incognito ? 'Save this chat' : 'Save to library';
				grid.append(this._action('save', label, state.saved ? 'Refresh the saved copy' : 'Keep it on this device', () => this.onSave(), { primary: !state.saved && state.incognito }));
			}
			if (!state.incognito && CC.site.privateChatPath) {
				grid.append(this._action('eye-off', 'Private chat', `Start a ${CC.site.temporaryName} chat`, () => (location.href = new URL(CC.site.privateChatPath, location.origin).href)));
			}
			grid.append(
				this._action('copy', 'Copy last answer', lastA ? oneLine(lastA.text, 40) : 'No answer yet', async () => CC.toast((await this._copy(lastA.text)) ? 'Last answer copied' : 'Copy failed'), { disabled: !lastA }),
				this._action('download', 'Download chat', chat?.messages?.length ? `${chat.messages.length} messages, Markdown` : 'Nothing to download yet', () => this._download(chat), { disabled: !chat?.messages?.length }),
				this._action('list', 'Open library', index.length ? `${index.length} saved chat${index.length === 1 ? '' : 's'}` : 'Your saved chats', () => {
					CC.store.openLibrary(null);
					this.close();
				}),
				this._action('eye-off', 'Hide page', 'Ctrl+Shift+H', () => {
					CC.panic?.(true);
					this.close({ instant: true });
				})
			);
			if (await CC.lock.isEnabled()) {
				grid.append(
					this._action('lock', 'Lock Zen', 'Ask for the passcode', async () => {
						CC.lock.lockNow();
						this.render();
					})
				);
			}
			quick.append(grid);
			body.append(quick);

			if (!locked && draft?.text && (!draft.site || draft.site === CC.site.id) && !CC.draft?.text()) {
				const d = el('div', 'z-sec');
				d.append(el('div', 'z-label', 'Unsent message found'), el('div', 'z-hint', oneLine(draft.text, 140)));
				const row = el('div', 'z-row');
				row.style.marginTop = '10px';
				row.append(
					button('Restore', 'z-btn z-btn--primary', () => this._insert(draft.text, 'your unsent message')),
					button('Discard', 'z-btn', async () => {
						await CC.store.clearDraft();
						this.render();
					})
				);
				d.append(row);
				body.append(d);
			}

			const nag = settings.backupNagDays;
			if (!locked && nag && index.length) {
				const since = settings.lastBackupAt || Math.min(...index.map((m) => m.savedAt || Date.now()));
				const days = Math.floor((Date.now() - since) / 86400e3);
				if (days >= nag) {
					const b = el('div', 'z-sec');
					b.append(
						el('div', 'z-hint', settings.lastBackupAt ? `Last backup was ${days} days ago.` : `Your ${index.length} saved chats have no backup yet.`),
						button('Back up now', 'z-btn z-btn--block', () => {
							CC.store.openLibrary(null, 'settings');
							this.close();
						})
					);
					body.append(b);
				}
			}
		}

		_action(icon, title, sub, onClick, { primary = false, disabled = false } = {}) {
			const b = el('button', `z-act${primary ? ' z-act--primary' : ''}`);
			b.type = 'button';
			b.disabled = disabled;
			const ico = el('span', 'z-actIco');
			ico.append(CC.icons.svg(icon, 15));
			const text = el('span', 'z-actText');
			text.append(el('b', null, title), el('small', null, sub));
			b.title = `${title}: ${sub}`;
			b.append(ico, text);
			b.addEventListener('click', onClick);
			return b;
		}

		// ---------- tab: Insert (move content into the message box) ----------
		async _insertTab(body) {
			const chat = CC.state?.chat;
			const who = CC.site.speaker;
			const C = CC.compose;
			const sel = CC.quote?.last?.() || '';
			const lastA = C.lastMessage(chat, 'assistant');
			const lastU = C.lastMessage(chat, 'user');
			const code = lastA ? C.codeBlocks(lastA.text) : [];
			const waiting = 'Needs a reply in this chat first';

			const groups = [
				{
					name: 'From this chat',
					items: [
						{ icon: 'quote', title: 'The text I selected, as a quote', sub: sel ? oneLine(sel, 70) : 'Select text on the page first', on: !!sel, run: () => this._insert(C.quote(sel), 'quote') },
						{ icon: 'quote', title: 'Last answer, as a quote', sub: lastA ? oneLine(lastA.text, 70) : waiting, on: !!lastA, run: () => this._insert(C.quote(lastA.text), 'last answer') },
						{ icon: 'code', title: 'Code from the last answer', sub: code.length ? `${code.length} code block${code.length > 1 ? 's' : ''}` : 'No code in the last answer', on: code.length > 0, run: () => this._insert(code.map((c) => `\`\`\`\n${c}\n\`\`\``).join('\n\n') + '\n', 'code') },
						{ icon: 'refresh', title: 'My last message again', sub: lastU ? oneLine(lastU.text, 70) : waiting, on: !!lastU, run: () => this._insert(lastU.text, 'your last message') },
						...[3, 5, 10].map((n) => ({ icon: 'chat', title: `Last ${n} messages`, sub: chat?.messages?.length ? 'From this conversation' : waiting, on: !!chat?.messages?.length, run: () => this._insert(`${C.lastN(chat, n, who)}\n\n`, `last ${n} messages`) }))
					]
				},
				{
					name: 'Prompts',
					items: [
						{ icon: 'list', title: 'Ask for a summary', sub: 'A prompt that summarises this chat', on: true, run: () => this._insert(C.SUMMARY_PROMPT, 'summary prompt') },
						{ icon: 'arrow', title: 'Ask for a handoff', sub: 'A prompt to carry on in a brand-new chat', on: true, run: () => this._insert(C.HANDOFF_PROMPT, 'handoff prompt') }
					]
				}
			];
			// Your earlier prompts in this chat, newest first: reuse or tweak one without scrolling up.
			const mine = (chat?.messages || []).filter((m) => m.role === 'user' && m.text).slice(-6, -1).reverse();
			if (mine.length) {
				groups.push({ name: 'Your earlier prompts', items: mine.map((m) => ({ icon: 'history', title: oneLine(m.text, 60), sub: m.at ? new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Earlier in this chat', on: true, run: () => this._insert(m.text, 'earlier prompt') })) });
			}
			const snippets = await CC.store.getSnippets();

			const { wrap, input } = this._findBox('Find an action or snippet', this.filter.insert);
			body.append(wrap);
			const list = el('div', 'z-list');
			list.setAttribute('role', 'listbox');
			body.append(list);
			const draw = () => {
				const q = this.filter.insert.trim().toLowerCase();
				const match = (t) => !q || (t || '').toLowerCase().includes(q);
				const nodes = [];
				for (const g of groups) {
					const items = g.items.filter((it) => match(it.title) || match(it.sub));
					if (!items.length) continue;
					nodes.push(el('div', 'z-label z-group', g.name));
					for (const it of items) nodes.push(this._item(it.icon, it.title, it.sub, it.on, it.run));
				}
				const own = snippets.filter((sn) => match(sn.code) || match(sn.body) || match(sn.title));
				if (own.length) nodes.push(el('div', 'z-label z-group', 'Your snippets'));
				for (const sn of own.slice(0, 8)) nodes.push(this._item('bolt', `{{${sn.code}}}`, oneLine(sn.body, 80), true, () => this._use(sn)));
				if (!nodes.length) nodes.push(this._empty('search', 'Nothing matches', 'Try another word, or make a snippet in the library.'));
				list.replaceChildren(...nodes);
			};
			input.addEventListener('input', () => {
				this.filter.insert = input.value;
				draw();
			});
			draw();

			const foot = el('div', 'z-pFoot');
			foot.append(
				button('Save my draft as a snippet', 'z-link', () => this._saveDraft()),
				button('Manage snippets', 'z-link', () => {
					CC.store.openLibrary(null, 'snippets');
					this.close();
				})
			);
			body.append(foot);
		}

		// ---------- tab: Saved ----------
		async _savedTab(body) {
			if (!(await CC.lock.isOpen())) {
				body.append(this._empty('lock', 'Locked', 'Open the library and enter your passcode to see saved chats.'));
				return;
			}
			const index = await CC.store.getIndex();
			const { wrap, input } = this._findBox('Find a saved chat', this.filter.saved);
			body.append(wrap);
			const list = el('div', 'z-list');
			list.setAttribute('role', 'listbox');
			body.append(list);
			const draw = () => {
				const q = this.filter.saved.trim().toLowerCase();
				const shown = index.filter((c) => !q || c.title.toLowerCase().includes(q) || (c.preview || '').toLowerCase().includes(q)).slice(0, 10);
				if (!shown.length) {
					list.replaceChildren(index.length ? this._empty('search', 'No chat matches', 'Search looks at titles and the first message.') : this._empty('save', 'Nothing saved yet', `Open a ${CC.site.temporaryName} chat and press Save.`));
					return;
				}
				list.replaceChildren(
					...shown.map((c) => {
						const item = this._item('chat', c.title, `${c.count} messages · ${CC.store.formatAgo(c.updatedAt)} · adds it as context`, true, async () => {
							const full = await CC.store.getChat(c.id);
							if (full) this._insert(CC.compose.continuePrompt(full, undefined, CC.siteOf(full).name), `"${c.title}" as context`);
						});
						item.title = 'Add this chat to your message as background, so a new chat can continue from it';
						const side = el('span', 'z-itemSide');
						const open = el('span', 'z-link', 'Open');
						open.setAttribute('role', 'button');
						open.addEventListener('click', (e) => {
							e.stopPropagation();
							CC.store.openLibrary(c.id);
							this.close();
						});
						side.append(open);
						item.append(side);
						item.classList.add('z-savedItem');
						return item;
					})
				);
			};
			input.addEventListener('input', () => {
				this.filter.saved = input.value;
				draw();
			});
			draw();
		}

		// ---------- tab: Guide ----------
		async _guide(body) {
			CC.diag?.render(body); // "Is Zen connected here?" first: what Zen can see on this page
			const intro = el('div', 'z-sec');
			const hint = el('div', 'z-hint');
			const keys = el('span');
			keys.style.whiteSpace = 'nowrap'; // keep "Alt C." together on one line
			keys.append(el('span', 'z-kbd', 'Alt'), ' ', el('span', 'z-kbd', 'C'), '.');
			hint.append('Everything Zen can do, and where to find it. Open or close this panel any time with ', keys);
			intro.append(hint);
			body.append(intro);
			for (const g of CC.features.forSite(CC.site.id)) {
				const sec = el('div', 'z-sec');
				sec.append(el('div', 'z-label', g.group));
				for (const f of g.items) {
					const item = el('div', 'z-guide');
					item.append(el('b', null, f.title), el('span', 'z-where', f.where), el('span', null, f.text));
					sec.append(item);
				}
				body.append(sec);
			}
		}

		// ---------- building blocks ----------
		_findBox(placeholder, value) {
			const wrap = el('div', 'z-find');
			const input = el('input', 'z-input');
			input.type = 'search';
			input.placeholder = placeholder;
			input.setAttribute('aria-label', placeholder);
			input.autocomplete = 'off';
			input.spellcheck = false;
			input.value = value;
			wrap.append(CC.icons.svg('search', 15), input, el('span', 'z-kbd', '/'));
			return { wrap, input };
		}

		_item(icon, title, sub, enabled, run) {
			const b = el('button', 'z-item');
			b.type = 'button';
			b.setAttribute('role', 'option');
			if (!enabled) b.setAttribute('aria-disabled', 'true');
			const ico = el('span', 'z-itemIco');
			ico.append(CC.icons.svg(icon, 15));
			const text = el('span', 'z-itemText');
			text.append(el('span', 'z-itemTitle', title), el('span', 'z-itemBody', sub));
			b.append(ico, text);
			b.addEventListener('click', () => enabled && run());
			return b;
		}

		_empty(icon, title, text) {
			const box = el('div', 'z-empty');
			box.append(CC.icons.svg(icon, 22), el('b', null, title), el('span', null, text));
			return box;
		}

		_iconBtn(name, label, onClick) {
			const b = el('button', 'z-iconBtn');
			b.type = 'button';
			b.title = label;
			b.setAttribute('aria-label', label);
			b.append(CC.icons.svg(name, 16));
			b.addEventListener('click', onClick);
			return b;
		}

		/** Keyboard inside the panel: Esc, /, arrows through lists and tabs. */
		_onKey(e) {
			if (e.key === 'Escape') {
				e.preventDefault();
				if (this.filling) return this.render();
				return this.close({ instant: true });
			}
			const path = e.composedPath();
			const inField = path[0]?.tagName === 'INPUT';
			const search = this.root.querySelector('.z-find input');
			if (e.key === '/' && !inField && search) {
				e.preventDefault();
				search.focus();
				search.select();
				return;
			}
			const tab = path.find((n) => n.classList?.contains('z-tab'));
			if (tab && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
				e.preventDefault();
				const ids = TABS.map(([id]) => id);
				const i = ids.indexOf(this.tab) + (e.key === 'ArrowRight' ? 1 : -1);
				this._switch(ids[(i + ids.length) % ids.length]);
				return;
			}
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				const items = [...this.root.querySelectorAll('.z-item:not([aria-disabled="true"])')];
				if (!items.length) return;
				e.preventDefault();
				const at = items.indexOf(path.find((n) => n.classList?.contains('z-item')));
				const next = at < 0 ? (e.key === 'ArrowDown' ? 0 : items.length - 1) : Math.max(0, Math.min(items.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
				items[next].focus();
				items[next].scrollIntoView({ block: 'nearest' });
				return;
			}
			if (e.key === 'Enter' && inField) {
				const first = this.root.querySelector('.z-item:not([aria-disabled="true"])');
				if (first) {
					e.preventDefault();
					first.click();
				}
			}
		}

		async _copy(text) {
			try {
				await navigator.clipboard.writeText(text);
				return true;
			} catch {
				return false;
			}
		}

		/** Save the open conversation as a Markdown file, straight from the page. */
		_download(chat) {
			if (!chat?.messages?.length) return;
			const lines = [`# ${chat.title || CC.site.defaultTitle}`, '', `*${CC.site.name} · exported by Zen on ${new Date().toLocaleString()}*`, ''];
			for (const m of chat.messages) {
				lines.push(`## ${m.role === 'user' ? 'You' : m.model ? `${CC.site.speaker} (${m.model})` : CC.site.speaker}`, '', m.text, '');
				if (m.files?.length) lines.push(`*Attached: ${m.files.join(', ')}*`, '');
			}
			const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
			const a = document.createElement('a');
			a.href = URL.createObjectURL(blob);
			a.download = `${(chat.title || 'chat').replace(/[^\w\- ]+/g, '').trim().slice(0, 60) || 'chat'}.md`;
			a.style.display = 'none';
			CC.layer.root.append(a);
			a.click();
			setTimeout(() => {
				URL.revokeObjectURL(a.href);
				a.remove();
			}, 1000);
			CC.toast('Downloaded as Markdown');
		}

		_use(sn) {
			const vars = variablesOf(sn.body);
			if (!vars.length) return this._insert(expand(sn.body), sn.title);
			this._fill(sn, vars);
		}

		// Snippet with {{variables}}: ask for the values, then insert.
		_fill(sn, vars) {
			this.filling = true;
			const frag = document.createDocumentFragment();
			const head = el('div', 'z-pHead');
			const title = el('div', 'z-pTitle');
			title.append(el('b', null, sn.title || `{{${sn.code}}}`), el('span', null, 'Fill in the blanks'));
			head.append(this._iconBtn('back', 'Back', () => this.render()), title);
			frag.append(head);
			const form = el('form', 'z-form');
			const inputs = vars.map((name) => {
				const label = el('label', 'z-field');
				label.append(el('span', null, name));
				const input = el('input', 'z-input');
				input.type = 'text';
				input.name = name;
				label.append(input);
				form.append(label);
				return input;
			});
			const go = el('button', 'z-btn z-btn--primary z-btn--block', 'Insert');
			go.type = 'submit';
			form.append(go);
			form.addEventListener('submit', (e) => {
				e.preventDefault();
				const values = Object.fromEntries(inputs.map((i) => [i.name, i.value]));
				this._insert(expand(sn.body, values), sn.title);
			});
			frag.append(form);
			this.root.replaceChildren(frag);
			this.bodyEl = null; // the next render() rebuilds header and tabs
			this.place();
			inputs[0]?.focus();
		}

		/** Put text in the message box (never sends), then close the panel so you can keep typing. */
		async _insert(text, label) {
			this.close({ instant: true });
			return CC.insert.intoWithToast(text, label);
		}

		async _saveDraft() {
			const draft = CC.draft?.text() || '';
			if (!draft) return CC.toast('Type a message first, then save it as a snippet');
			const saved = await CC.store.saveSnippet({ code: CC.store.toCode(draft.split(/\s+/).slice(0, 3).join('-')), body: draft, autoCode: true });
			CC.toast(`Saved as {{${saved.code}}}. Type that in any message to use it.`, 6000);
			this.render();
		}
	}

	CC.ZenPanel = ZenPanel;
})();
