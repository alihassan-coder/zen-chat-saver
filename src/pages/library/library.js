(() => {
	'use strict';

	const CC = globalThis.Zen;
	const { store, markdown } = CC;
	const $ = (id) => document.getElementById(id);

	const IDS = ['app', 'list', 'list-empty', 'search', 'tab-all', 'tab-starred', 'tab-snippets', 'n-all', 'n-starred', 'n-snippets', 'tagbar', 'settings-btn',
		'reader', 'welcome', 'chat', 'title', 'meta', 'tags', 'note', 'messages', 'star', 'continue', 'back', 'more-btn',
		'more-pop', 'jump-label', 'jump-sep', 'jump-list', 'snip-back', 'font-down', 'font-up', 'wide', 'serif', 'snip', 'snip-code', 'snip-body',
		'snip-save', 'snip-copy', 'snip-delete', 'settings', 'settings-back', 'retention', 'backup', 'restore',
		'restore-file', 'export-all', 'wipe', 'storage', 'guide', 'guide-btn', 'open-chat', 'accounts-card', 'start-claude', 'start-chatgpt', 'toast', 'toast-text', 'toast-undo', 'sort', 'filter', 'help', 'help-close', 'lock', 'lock-form',
		'lock-input', 'lock-error', 'lock-state', 'passcode-new', 'passcode-current', 'passcode-set', 'passcode-remove', 'lock-now', 'autolock', 'nudge', 'backup-nag', 'theme'];
	const els = Object.fromEntries(IDS.map((id) => [id, $(id)]));

	let chats = [];
	let shownStamp = '';
	let snippets = [];
	let settings = { ...store.DEFAULT_SETTINGS };
	let selectedId = null;
	let selectedSnippet = null; // id, or 'new'
	let tab = 'all'; // all | starred | snippets | settings
	let activeTag = null;
	let toastTimer = null;
	let undoAction = null;
	let marks = [];
	let markIndex = -1;

	// ---------- helpers ----------
	function el(tag, className, text) {
		const n = document.createElement(tag);
		if (className) n.className = className;
		if (text != null) n.textContent = text;
		return n;
	}
	const fmtDate = (ms) => (ms ? new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '');
	const current = () => chats.find((c) => c.id === selectedId) || null;
	const SITE_NAMES = { claude: 'Claude', chatgpt: 'ChatGPT' };
	const siteName = (c) => SITE_NAMES[c.site] || 'Claude'; // chats saved before ChatGPT support have no site
	const speaker = (m, c = current()) => (m.role === 'user' ? 'You' : siteName(c || {}));
	const icon = (name, size = 16) => CC.icons.svg(name, size);
	function shortAgo(ms) {
		const sec = Math.floor((Date.now() - ms) / 1000);
		if (sec < 60) return 'now';
		const min = Math.floor(sec / 60);
		if (min < 60) return `${min}m`;
		const hrs = Math.floor(min / 60);
		if (hrs < 24) return `${hrs}h`;
		const days = Math.floor(hrs / 24);
		if (days < 7) return `${days}d`;
		return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
	}
	const LONG_MESSAGE = 2200; // characters; longer messages start collapsed
	const wordCount = (c) => c.messages.reduce((n, m) => n + (m.text.match(/\S+/g) || []).length, 0);

	async function copyText(text) {
		try {
			await navigator.clipboard.writeText(text);
			return true;
		} catch {
			return false;
		}
	}

	function toast(msg, { undo = null, ms = 2200 } = {}) {
		els['toast-text'].textContent = msg;
		undoAction = undo;
		els['toast-undo'].classList.toggle('hidden', !undo);
		els.toast.classList.add('show');
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => {
			els.toast.classList.remove('show');
			undoAction = null;
		}, undo ? 7000 : ms);
	}
	els['toast-undo'].addEventListener('click', () => {
		const fn = undoAction;
		undoAction = null;
		els.toast.classList.remove('show');
		if (fn) fn();
	});

	// reading preferences live on this device only
	const prefs = { font: 17, wide: false, serif: true, sidebar: 'open' }; // sidebar: 'open' | 'collapsed'
	try {
		Object.assign(prefs, JSON.parse(localStorage.getItem('zen_prefs') || '{}'));
	} catch {
		/* storage can be unavailable */
	}
	function applyPrefs() {
		const root = document.documentElement;
		root.style.setProperty('--read-size', `${prefs.font}px`);
		root.style.setProperty('--read-width', prefs.wide ? '980px' : '720px');
		document.body.classList.toggle('no-serif', !prefs.serif);
		els.wide.checked = prefs.wide;
		els.serif.checked = prefs.serif;
		savePrefs();
	}
	function savePrefs() {
		try {
			localStorage.setItem('zen_prefs', JSON.stringify(prefs));
		} catch {
			/* ignore */
		}
	}

	// ---------- data ----------
	async function load() {
		[chats, snippets, settings] = await Promise.all([store.getAllChats(), store.getSnippets(), store.getSettings()]);
		chats.sort((a, b) => b.updatedAt - a.updatedAt);
		if (selectedId && !current()) selectedId = null;
		document.body.classList.toggle('blur-private', !!settings.blurPrivate);
		syncSettingsForm();
		renderAccountFilter();
		renderAccounts();
		renderTagbar();
		renderList();
		if (tab === 'snippets') {
			if (!els.snip.contains(document.activeElement)) renderSnippetEditor(); // never clobber what you are typing
		} else if (tab !== 'settings') {
			const c = current();
			const stamp = c ? `${c.id}:${c.updatedAt}:${c.title}:${c.starred}:${c.note || ''}:${(c.tags || []).join()}:${c.site}` : '';
			if (stamp !== shownStamp || !c) renderChat(); // keep scroll position and "Show more" state when nothing about this chat changed
			shownStamp = stamp;
		}
	}

	// ---------- sidebar ----------
	// Search syntax: words must all match; "exact phrase"; -word excludes.
	function parseQuery(raw) {
		const include = [];
		const exclude = [];
		for (const m of raw.matchAll(/(-?)"([^"]+)"|(-?)(\S+)/g)) {
			const term = (m[2] || m[4] || '').toLowerCase();
			if (!term || term === '-') continue;
			((m[1] || m[3]) === '-' ? exclude : include).push(term);
		}
		return { include, exclude };
	}

	const SORTS = {
		recent: (a, b) => b.updatedAt - a.updatedAt,
		oldest: (a, b) => a.savedAt - b.savedAt,
		title: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }),
		longest: (a, b) => b.messages.length - a.messages.length
	};

	// ---------- accounts (Claude organisations) ----------
	const accountIds = () => [...new Set(chats.map((c) => c.orgId).filter(Boolean))];
	const accountName = (orgId) => (settings.accountNames || {})[orgId] || `Account ${String(orgId).slice(0, 6)}`;

	/** The Filter menu gets one entry per account once you have saved chats from more than one. */
	function renderAccountFilter() {
		const keep = els.filter.value;
		for (const o of [...els.filter.options]) if (o.value.startsWith('acct:')) o.remove();
		const ids = accountIds();
		if (ids.length > 1) {
			for (const id of ids) {
				const o = el('option', null, accountName(id));
				o.value = `acct:${id}`;
				els.filter.append(o);
			}
		}
		els.filter.value = [...els.filter.options].some((o) => o.value === keep) ? keep : 'all';
	}

	function renderAccounts() {
		const ids = accountIds();
		const rows = ids.map((id) => {
			const row = el('label', 'row');
			const text = el('span', 'row-text');
			text.append(el('b', null, `Account ${id.slice(0, 6)}`), el('small', null, `${chats.filter((c) => c.orgId === id).length} saved chats`));
			const input = el('input', 'input');
			input.type = 'text';
			input.maxLength = 30;
			input.placeholder = 'Name, e.g. Work';
			input.value = (settings.accountNames || {})[id] || '';
			input.setAttribute('aria-label', `Name for account ${id.slice(0, 6)}`);
			input.style.maxWidth = '180px';
			input.addEventListener('change', () => store.setSettings({ accountNames: { ...(settings.accountNames || {}), [id]: input.value.trim() } }));
			row.append(text, input);
			return row;
		});
		const note = el('div', 'row');
		const noteText = el('span', 'row-text');
		noteText.append(el('small', null, rows.length
			? 'Name your accounts so you can tell their chats apart. With more than one account, the chat list shows the name and the Filter menu can show one account at a time.'
			: 'Chats saved from Claude remember which account they came from. Once you have chats from more than one account, they appear here.'));
		note.append(noteText);
		els['accounts-card'].replaceChildren(note, ...rows);
	}

	function passesFilter(c) {
		const f = els.filter.value;
		if (f.startsWith('acct:')) return c.orgId === f.slice(5);
		if (f === 'claude') return c.site !== 'chatgpt';
		if (f === 'chatgpt') return c.site === 'chatgpt';
		if (f === 'notes') return !!(c.note || '').trim();
		if (f === 'tagged') return (c.tags || []).length > 0;
		return true;
	}

	// Lower-cased searchable text per chat, rebuilt only when that chat changes (searching must stay fast on big libraries).
	const hayCache = new Map();
	function haystack(c) {
		const stamp = `${c.updatedAt}:${c.title}:${c.note || ''}:${(c.tags || []).join()}`;
		const hit = hayCache.get(c.id);
		if (hit && hit.stamp === stamp) return hit.text;
		const text = [c.title, c.note || '', (c.tags || []).join(' '), ...c.messages.map((m) => m.text)].join('\n').toLowerCase();
		hayCache.set(c.id, { stamp, text });
		return text;
	}

	function visibleChats() {
		const { include, exclude } = parseQuery(els.search.value);
		const shown = chats.filter((c) => {
			if (tab === 'starred' && !c.starred) return false;
			if (activeTag && !(c.tags || []).includes(activeTag)) return false;
			if (!passesFilter(c)) return false;
			if (!include.length && !exclude.length) return true;
			const hay = haystack(c);
			return include.every((t) => hay.includes(t)) && !exclude.some((t) => hay.includes(t));
		});
		return shown.sort(SORTS[els.sort.value] || SORTS.recent);
	}

	function groupLabel(ms) {
		const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
		const today = startOfDay(new Date());
		if (ms >= today) return 'Today';
		if (ms >= today - 86400e3) return 'Yesterday';
		if (ms >= today - 6 * 86400e3) return 'This week';
		if (ms >= today - 29 * 86400e3) return 'This month';
		return 'Earlier';
	}

	function renderTagbar() {
		const all = [...new Set(chats.flatMap((c) => c.tags || []))].sort();
		if (activeTag && !all.includes(activeTag)) activeTag = null;
		els.tagbar.classList.toggle('hidden', !all.length || tab === 'snippets');
		els.tagbar.replaceChildren(
			...all.map((t) => {
				const chip = el('button', `chip${t === activeTag ? ' is-on' : ''}`, `#${t}`);
				chip.type = 'button';
				chip.addEventListener('click', () => {
					activeTag = activeTag === t ? null : t;
					renderTagbar();
					renderList();
				});
				return chip;
			})
		);
	}

	function renderList() {
		els.list.replaceChildren();
		if (tab === 'snippets') return renderSnippetList();

		const shown = visibleChats();
		els['n-all'].textContent = chats.length || '';
		els['n-starred'].textContent = chats.filter((c) => c.starred).length || '';
		els['n-snippets'].textContent = snippets.length || '';
		let lastGroup = null;
		for (const c of shown) {
			const group = els.sort.value === 'recent' ? groupLabel(c.updatedAt) : null;
			if (group && group !== lastGroup) {
				els.list.appendChild(el('li', 'group', group));
				lastGroup = group;
			}
			const li = el('li');
			const btn = el('button', `item${c.id === selectedId && tab !== 'settings' ? ' is-active' : ''}`);
			btn.type = 'button';
			const first = c.messages.find((m) => m.role === 'user') || c.messages[0];
			const row = el('div', 'item-row');
			row.append(el('span', 'item-title', c.title));
			if (c.site === 'chatgpt') row.append(el('span', 'item-site', 'GPT'));
			else if (c.orgId && accountIds().length > 1) row.append(el('span', 'item-site', accountName(c.orgId)));
			if (c.starred) {
				const star = el('span', 'item-star');
				star.append(icon('star-fill', 12));
				row.append(star);
			}
			const time = el('time', 'item-time', shortAgo(c.updatedAt));
			time.title = fmtDate(c.updatedAt);
			row.append(time);
			btn.append(row, el('div', 'item-preview', (first?.text || '').replace(/\s+/g, ' ').slice(0, 140)));
			btn.addEventListener('click', () => select(c.id));
			li.appendChild(btn);
			els.list.appendChild(li);
		}
		const empty = !shown.length;
		els['list-empty'].classList.toggle('hidden', !empty);
		if (empty) {
			els['list-empty'].textContent = chats.length
				? tab === 'starred' && !els.search.value && !activeTag ? 'No starred chats yet.' : 'No chats match.'
				: 'Nothing saved yet.';
		}
	}

	function select(id) {
		if (tab === 'settings' || tab === 'snippets') setTab('all', { keepList: true });
		selectedId = id;
		setDrawer(false);
		history.replaceState(null, '', `#${encodeURIComponent(id)}`);
		renderList();
		renderChat({ jump: true });
	}

	// ---------- reader ----------
	function showPane(name) {
		els.welcome.classList.toggle('hidden', name !== 'welcome');
		els.chat.classList.toggle('hidden', name !== 'chat');
		els.snip.classList.toggle('hidden', name !== 'snippets');
		els.settings.classList.toggle('hidden', name !== 'settings');
		els.app.classList.toggle('is-reading', name !== 'welcome');
	}

	function renderChat({ jump = false } = {}) {
		const c = current();
		showPane(c ? 'chat' : 'welcome');
		if (!c) return;

		els.title.textContent = c.title;
		document.title = `${c.title} · Zen`;
		const words = wordCount(c);
		els.meta.textContent = `${c.messages.length} messages · saved ${new Date(c.savedAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}${c.updatedAt > c.savedAt + 60000 ? ` · updated ${store.formatAgo(c.updatedAt)}` : ''}`;
		const mins = Math.max(1, Math.round(words / 230)); // typical reading speed
		els.meta.textContent += ` · about ${mins} min read`;
		els.meta.title = `${words.toLocaleString()} words · about ${Math.ceil(words * 1.33).toLocaleString()} tokens`;
		els.star.replaceChildren(icon(c.starred ? 'star-fill' : 'star', 18));
		els.star.setAttribute('aria-pressed', String(!!c.starred));
		els.star.title = c.starred ? 'Remove star' : 'Star this chat';
		if (document.activeElement !== els.note) els.note.value = c.note || '';
		renderTags(c);

		const frag = document.createDocumentFragment();
		const searching = parseQuery(els.search.value).include.length > 0;
		c.messages.forEach((m, i) => {
			const wrap = el('section', `msg msg--${m.role}`);
			wrap.id = `m${i}`;
			const head = el('div', 'msg-head');
			head.append(el('span', `msg-name${m.role === 'user' ? ' sr-only' : ''}`, speaker(m)));
			if (m.model) head.append(el('span', 'msg-model', m.model));
			if (m.at) head.append(el('time', null, new Date(m.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })));
			const copy = el('button', 'msg-copy');
			copy.type = 'button';
			copy.dataset.index = String(i);
			copy.title = 'Copy message';
			copy.setAttribute('aria-label', 'Copy message');
			copy.append(icon('copy', 14));
			head.append(copy);
			const fork = el('button', 'msg-copy msg-fork');
			fork.type = 'button';
			fork.dataset.index = String(i);
			fork.title = 'Copy a prompt that continues from this message in a new chat';
			fork.setAttribute('aria-label', 'Fork from this message');
			fork.append(icon('arrow', 14));
			head.append(fork);

			const body = el('div', 'msg-body');
			if (m.role === 'user') body.textContent = m.text;
			else body.innerHTML = markdown.render(m.text); // renderer escapes all input

			wrap.append(head, body);
			if (m.text.length > LONG_MESSAGE && !searching) {
				body.classList.add('is-clamped');
				const more = el('button', 'btn btn-quiet msg-more', 'Show more');
				more.type = 'button';
				more.addEventListener('click', () => {
					const open = body.classList.toggle('is-clamped');
					more.textContent = open ? 'Show more' : 'Show less';
				});
				wrap.append(more);
			}
			if (m.files?.length) {
				const files = el('div', 'files');
				for (const f of m.files) files.append(el('span', 'file', f));
				wrap.append(files);
			}
			frag.appendChild(wrap);
		});
		els.messages.replaceChildren(frag);
		renderJump(c);
		highlight({ scroll: jump });
		if (jump) els.reader.scrollTo({ top: 0 });
	}

	// ----- find-in-chat highlighting -----
	function highlight({ scroll = false } = {}) {
		marks = [];
		markIndex = -1;
		const { include } = parseQuery(els.search.value);
		if (!include.length || !current() || tab === 'snippets' || tab === 'settings') return;
		const pattern = new RegExp(include.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
		const walker = document.createTreeWalker(els.messages, NodeFilter.SHOW_TEXT, {
			acceptNode: (n) => (n.parentElement.closest('button, .md-lang') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
		});
		const nodes = [];
		while (walker.nextNode()) nodes.push(walker.currentNode);
		for (const node of nodes) {
			const text = node.nodeValue;
			pattern.lastIndex = 0;
			let hit = pattern.exec(text);
			if (!hit) continue;
			let from = 0;
			const frag = document.createDocumentFragment();
			while (hit) {
				frag.append(text.slice(from, hit.index));
				const mark = el('mark', null, hit[0]);
				marks.push(mark);
				frag.append(mark);
				from = hit.index + hit[0].length;
				hit = pattern.exec(text);
			}
			frag.append(text.slice(from));
			node.replaceWith(frag);
		}
		if (marks.length && scroll) stepMatch(0);
	}

	function stepMatch(delta) {
		if (!marks.length) return;
		marks[markIndex]?.classList.remove('is-current');
		markIndex = (markIndex + delta + marks.length) % marks.length;
		const m = marks[markIndex];
		m.classList.add('is-current');
		m.scrollIntoView({ block: 'center', behavior: 'auto' });
		toast(`Match ${markIndex + 1} of ${marks.length}`, { ms: 1200 });
	}

	// ----- tags + note -----
	function renderTags(c) {
		const tags = c.tags || [];
		const nodes = tags.map((t) => {
			const chip = el('span', 'tag');
			chip.append(document.createTextNode(`#${t}`));
			const x = el('button');
			x.append(icon('close', 12));
			x.type = 'button';
			x.setAttribute('aria-label', `Remove tag ${t}`);
			x.addEventListener('click', () => store.patchChat(c.id, { tags: tags.filter((y) => y !== t) }));
			chip.append(x);
			return chip;
		});
		const input = el('input', 'tag-input');
		input.placeholder = 'Add tag';
		input.maxLength = 30;
		input.setAttribute('aria-label', 'Add a tag');
		input.addEventListener('keydown', (e) => {
			if (e.key !== 'Enter' && e.key !== ',') return;
			e.preventDefault();
			const t = input.value.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-');
			if (t && !tags.includes(t) && tags.length < 20) store.patchChat(c.id, { tags: [...tags, t] });
			else input.value = '';
		});
		els.tags.replaceChildren(...nodes, input);
	}

	els.note.addEventListener('change', () => {
		const c = current();
		if (c && els.note.value.trim() !== (c.note || '')) store.patchChat(c.id, { note: els.note.value.trim() });
	});

	// ----- "Jump to": your prompts in a long chat -----
	function renderJump(c) {
		const items = c.messages.map((m, i) => ({ m, i })).filter(({ m }) => m.role === 'user');
		els['jump-label'].classList.toggle('hidden', items.length < 2);
		els['jump-sep'].classList.toggle('hidden', items.length < 2);
		els['jump-list'].replaceChildren(
			...(items.length < 2 ? [] : items.map(({ m, i }, n) => {
				const b = el('button', 'outline-item');
				b.type = 'button';
				b.setAttribute('role', 'menuitem');
				b.append(el('i', null, String(n + 1)), el('span', null, m.text.replace(/\s+/g, ' ').slice(0, 60) || '(attachment)'));
				b.addEventListener('click', () => {
					closeMenu();
					document.getElementById(`m${i}`)?.scrollIntoView({ behavior: 'auto', block: 'start' });
				});
				return b;
			}))
		);
	}

	els.messages.addEventListener('click', async (e) => {
		const c = current();
		const msgBtn = e.target.closest('.msg-copy:not(.msg-fork)');
		if (msgBtn && c) {
			toast((await copyText(c.messages[+msgBtn.dataset.index].text)) ? 'Message copied' : 'Copy failed');
			return;
		}
		const forkBtn = e.target.closest('.msg-fork');
		if (forkBtn && c) {
			toast((await copyText(continuePrompt(c, +forkBtn.dataset.index + 1))) ? 'Prompt copied. Paste it into a new chat' : 'Copy failed');
			return;
		}
		const codeBtn = e.target.closest('.md-copy');
		if (codeBtn) {
			const ok = await copyText(codeBtn.parentElement.querySelector('code').textContent);
			codeBtn.textContent = ok ? 'Copied' : 'Failed';
			setTimeout(() => (codeBtn.textContent = 'Copy'), 1200);
		}
	});

	// ---------- chat actions ----------
	function startRename() {
		const c = current();
		if (!c) return;
		const input = el('input', 'chat-title-input');
		input.value = c.title;
		input.maxLength = 120;
		input.setAttribute('aria-label', 'Chat title');
		els.title.replaceWith(input);
		input.focus();
		input.select();
		let done = false;
		const finish = async (commit) => {
			if (done) return;
			done = true;
			const next = input.value.trim();
			input.replaceWith(els.title);
			if (commit && next && next !== c.title) await store.patchChat(c.id, { title: next });
		};
		input.addEventListener('keydown', (e) => {
			if (e.key === 'Enter') finish(true);
			if (e.key === 'Escape') finish(false);
		});
		input.addEventListener('blur', () => finish(true));
	}
	els.title.addEventListener('click', startRename);
	els.title.addEventListener('keydown', (e) => {
		if (e.key === 'Enter') startRename();
	});

	els.star.addEventListener('click', () => {
		const c = current();
		if (c) store.patchChat(c.id, { starred: !c.starred });
	});

	async function deleteCurrent() {
		const c = current();
		if (!c) return;
		const backup = { ...c };
		selectedId = null;
		history.replaceState(null, '', location.pathname);
		await store.deleteChat(c.id);
		toast('Chat deleted', {
			undo: async () => {
				await store.putChat(backup);
				await store.patchChat(backup.id, { starred: backup.starred, updatedAt: backup.updatedAt, savedAt: backup.savedAt });
				select(backup.id);
			}
		});
	}

	els.back.addEventListener('click', () => {
		selectedId = null;
		history.replaceState(null, '', location.pathname);
		renderList();
		renderChat();
	});

	/** Prompt that lets a fresh chat pick up after the first `count` messages (all of them by default). */
	function continuePrompt(c, count = c.messages.length) {
		return CC.compose.continuePrompt(c, count, siteName(c));
	}

	// ---------- open the original chat / continue in a new one ----------
	function openTab(url) {
		const tabs = (globalThis.browser || globalThis.chrome)?.tabs;
		if (tabs?.create) tabs.create({ url });
		else window.open(url, '_blank', 'noopener');
	}

	/** Open the chat where it lives. The site page checks it loads; if not, it offers to add the conversation to a new chat. */
	async function openOriginal(c) {
		if (!c.url || !CC.isKnownChatUrl(c.url)) return newChatWithContext(c, 'This chat has no saved address, so ');
		await store.setPending({ mode: 'open', chatId: c.id, site: c.site || 'claude' });
		openTab(c.url);
		toast('Opening the original chat. If it is gone, Zen will offer to add this conversation to a new chat.', { ms: 5000 });
	}

	/** Start a new private chat on the same site with the whole saved conversation in the message box. */
	async function newChatWithContext(c, lead = '') {
		const site = CC.siteOf(c);
		await store.setPending({ mode: 'insert', chatId: c.id, site: c.site || 'claude' });
		openTab(site.origin + site.privateChat);
		toast(`${lead}Opening a new private ${site.name} chat with this conversation in the message box.`, { ms: 5000 });
	}

	for (const key of ['claude', 'chatgpt']) {
		els[`start-${key}`].addEventListener('click', () => openTab(CC.sites[key].origin + CC.sites[key].privateChat));
	}

	els['open-chat'].addEventListener('click', () => {
		const c = current();
		if (c) openOriginal(c);
	});
	els.continue.addEventListener('click', () => {
		const c = current();
		if (c) newChatWithContext(c);
	});

	// ---------- export / copy ----------
	function toMarkdown(c, { frontMatter = false } = {}) {
		const out = [];
		if (frontMatter) {
			out.push('---', `title: ${JSON.stringify(c.title)}`, `source: ${c.site === 'chatgpt' ? 'chatgpt' : 'claude'}`);
			if (c.model) out.push(`model: ${JSON.stringify(c.model)}`);
			out.push(`saved: ${new Date(c.savedAt).toISOString()}`, `updated: ${new Date(c.updatedAt).toISOString()}`, `messages: ${c.messages.length}`);
			out.push(`tags: [${(c.tags || []).map((t) => JSON.stringify(t)).join(', ')}]`, '---', '');
		}
		out.push(`# ${c.title}`, '', `*Saved ${fmtDate(c.savedAt)} · ${c.messages.length} messages*`);
		if ((c.tags || []).length) out.push('', c.tags.map((t) => `#${t}`).join(' '));
		if (c.note) out.push('', `> ${c.note}`);
		out.push('');
		for (const m of c.messages) {
			out.push(`## ${speaker(m, c)}`, '', m.text);
			if (m.files?.length) out.push('', m.files.map((f) => `📎 ${f}`).join('  '));
			out.push('');
		}
		return out.join('\n');
	}

	const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

	/** One self-contained web page: no scripts, no external files. */
	function toHtml(c) {
		const body = c.messages
			.map((m) => {
				const who = escHtml(speaker(m, c));
				const text = m.role === 'user' ? `<p>${escHtml(m.text).replace(/\n/g, '<br>')}</p>` : markdown.render(m.text);
				return `<section class="m ${m.role}"><h2>${who}</h2>${text}</section>`;
			})
			.join('\n');
		const css = 'body{font:17px/1.6 Georgia,serif;max-width:720px;margin:40px auto;padding:0 16px;color:#1f1d1a}h1{font-size:28px}.meta{color:#777;font:13px system-ui}' +
			'.m h2{font:600 12px system-ui;text-transform:uppercase;letter-spacing:.06em;color:#777;margin:28px 0 4px}.user p{background:#f0eee6;padding:10px 14px;border-radius:14px;display:inline-block}' +
			'pre{background:#f6f5f1;padding:12px;border-radius:8px;overflow:auto;font-size:14px}code{font-family:ui-monospace,monospace}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:4px 8px}' +
			'@media(prefers-color-scheme:dark){body{background:#1b1b1a;color:#e8e6df}.user p{background:#2c2b28}pre{background:#252522}}@media print{body{margin:0}}';
		return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escHtml(c.title)}</title><style>${css}</style></head><body><h1>${escHtml(c.title)}</h1><p class="meta">${escHtml(siteName(c))} · saved ${escHtml(fmtDate(c.savedAt))} · ${c.messages.length} messages</p>\n${body}\n</body></html>`;
	}

	function toText(c) {
		const out = [c.title, '='.repeat(Math.min(c.title.length, 60)), ''];
		for (const m of c.messages) out.push(`${speaker(m, c)}:`, m.text, '');
		return out.join('\n');
	}

	function codeBlocks(c) {
		const blocks = [];
		for (const m of c.messages) {
			for (const match of m.text.matchAll(/(```|~~~)[^\n]*\n([\s\S]*?)\1/g)) blocks.push(match[2].replace(/\n$/, ''));
		}
		return blocks;
	}

	function download(name, text, type) {
		const url = URL.createObjectURL(new Blob([text], { type }));
		const a = el('a');
		a.href = url;
		a.download = name;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
	const safeName = (t) => (t.replace(/[\\/:*?"<>|]+/g, '').trim() || 'chat').slice(0, 80);

	async function runAction(fmt) {
		if (fmt === 'delete') return deleteCurrent();
		const c = current();
		if (!c) return;
		const base = safeName(c.title);
		if (fmt === 'md') download(`${base}.md`, toMarkdown(c), 'text/markdown');
		else if (fmt === 'md-fm') download(`${base}.md`, toMarkdown(c, { frontMatter: true }), 'text/markdown');
		else if (fmt === 'html') download(`${base}.html`, toHtml(c), 'text/html');
		else if (fmt === 'expand') {
			const bodies = [...els.messages.querySelectorAll('.msg-body')].filter((b) => b.parentElement.querySelector('.msg-more'));
			const collapse = bodies.length && bodies.every((b) => !b.classList.contains('is-clamped'));
			for (const b of bodies) {
				b.classList.toggle('is-clamped', collapse);
				b.parentElement.querySelector('.msg-more').textContent = collapse ? 'Show more' : 'Show less';
			}
			if (!bodies.length) toast('No long messages in this chat');
		} else if (fmt === 'txt') download(`${base}.txt`, toText(c), 'text/plain');
		else if (fmt === 'json') download(`${base}.json`, JSON.stringify(c, null, 2), 'application/json');
		else if (fmt === 'print') window.print();
		else if (fmt === 'link') toast(c.url && CC.isKnownChatUrl(c.url) ? ((await copyText(c.url)) ? 'Link copied' : 'Copy failed') : 'This chat has no saved link');
		else if (fmt === 'continue-copy') toast((await copyText(continuePrompt(c))) ? 'Prompt copied. Paste it into a new chat' : 'Copy failed');
		else if (fmt === 'copy') toast((await copyText(toMarkdown(c))) ? 'Whole chat copied' : 'Copy failed');
		else if (fmt === 'code') {
			const blocks = codeBlocks(c);
			toast(!blocks.length ? 'No code in this chat' : (await copyText(blocks.join('\n\n'))) ? `Copied ${blocks.length} code block${blocks.length > 1 ? 's' : ''}` : 'Copy failed');
		}
	}

	// ---------- sidebar: collapses to a rail on wide windows, slides in as a drawer on narrow ones ----------
	const narrowMQ = matchMedia('(max-width: 899px)');
	const isNarrow = () => narrowMQ.matches;
	const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
	const side = $('side');
	const sideToggle = $('side-toggle');
	const railExpand = $('rail-expand');
	const isCollapsed = () => els.app.classList.contains('is-collapsed');
	const isDrawer = () => els.app.classList.contains('is-drawer');
	const sideShown = () => (isNarrow() ? isDrawer() : !isCollapsed());

	/** Run a class change with every sidebar transition switched off (keyboard toggles, first paint). */
	function withoutMotion(fn) {
		els.app.classList.add('no-anim');
		fn();
		void els.app.offsetWidth;
		requestAnimationFrame(() => requestAnimationFrame(() => els.app.classList.remove('no-anim')));
	}
	function syncSideLabels() {
		const shown = sideShown();
		const verb = isNarrow() ? 'Close' : 'Hide';
		sideToggle.title = `${verb} sidebar ([)`;
		sideToggle.setAttribute('aria-label', `${verb} sidebar`);
		sideToggle.setAttribute('aria-expanded', String(shown));
		railExpand.setAttribute('aria-expanded', String(shown));
	}
	/** The pane the reader is showing, for the FLIP glide when the reading column changes width. */
	const visiblePane = () => {
		const pane = [els.chat, els.snip, els.settings, els.welcome].find((n) => !n.classList.contains('hidden'));
		return pane === els.welcome ? pane.firstElementChild : pane;
	};

	function setCollapsed(collapsed, { animate = true } = {}) {
		if (isNarrow() || isCollapsed() === collapsed) return;
		const move = animate && !calm();
		const pane = move ? visiblePane() : null;
		const before = pane?.getBoundingClientRect().left;
		const apply = () => els.app.classList.toggle('is-collapsed', collapsed);
		if (move) apply();
		else withoutMotion(apply);
		prefs.sidebar = collapsed ? 'collapsed' : 'open';
		savePrefs();
		syncSideLabels();
		if (pane) {
			const dx = before - pane.getBoundingClientRect().left; // glide the text from where it was, not a width animation
			if (Math.abs(dx) > 1) pane.animate([{ transform: `translateX(${dx}px)`, opacity: 0.55 }, { transform: 'none', opacity: 1 }], { duration: collapsed ? 180 : 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
		}
		if (collapsed && side.contains(document.activeElement)) railExpand.focus({ preventScroll: true });
		if (!collapsed && document.activeElement === railExpand) sideToggle.focus({ preventScroll: true });
	}

	function setDrawer(open, { animate = true } = {}) {
		if (!isNarrow() || isDrawer() === open) return;
		const apply = () => els.app.classList.toggle('is-drawer', open);
		if (animate && !calm()) apply();
		else withoutMotion(apply);
		syncSideLabels();
		if (!open && side.contains(document.activeElement)) railExpand.focus({ preventScroll: true });
	}
	const toggleSidebar = (opts) => (isNarrow() ? setDrawer(!isDrawer(), opts) : setCollapsed(!isCollapsed(), opts));
	const showSidebar = (opts) => (isNarrow() ? setDrawer(true, opts) : setCollapsed(false, opts));

	// a keyboard-activated button click has detail 0: those toggles happen instantly
	sideToggle.addEventListener('click', (e) => toggleSidebar({ animate: e.detail !== 0 }));
	railExpand.addEventListener('click', (e) => showSidebar({ animate: e.detail !== 0 }));
	$('rail-search').addEventListener('click', (e) => {
		showSidebar({ animate: e.detail !== 0 });
		els.search.focus({ preventScroll: true });
	});
	for (const b of document.querySelectorAll('.rail-tab')) {
		b.addEventListener('click', (e) => {
			setTab(b.dataset.tab);
			showSidebar({ animate: e.detail !== 0 });
		});
	}
	$('rail-guide').addEventListener('click', () => els['guide-btn'].click());
	$('rail-settings').addEventListener('click', () => els['settings-btn'].click());
	$('scrim').addEventListener('click', () => setDrawer(false));
	narrowMQ.addEventListener('change', () => {
		withoutMotion(() => els.app.classList.remove('is-drawer'));
		syncSideLabels();
	});

	// swipe the drawer away (touch and pen; a mouse drag selects text as usual)
	let drag = null;
	side.addEventListener('pointerdown', (e) => {
		if (!isNarrow() || !isDrawer() || e.pointerType === 'mouse') return;
		drag = { id: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, pt: e.timeStamp, dx: 0, v: 0, active: false };
	});
	side.addEventListener('pointermove', (e) => {
		if (!drag || e.pointerId !== drag.id) return;
		const dx = e.clientX - drag.x;
		const dy = e.clientY - drag.y;
		if (!drag.active) {
			if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) drag = null; // it is a scroll
			if (!drag || Math.abs(dx) < 10) return;
			drag.active = true;
			side.setPointerCapture(e.pointerId);
			side.style.transition = 'none';
		}
		drag.dx = dx < 0 ? dx : (dx * 40) / (40 + dx); // past the open edge it resists, never runs away
		drag.v = (e.clientX - drag.px) / Math.max(1, e.timeStamp - drag.pt);
		drag.px = e.clientX;
		drag.pt = e.timeStamp;
		side.style.transform = `translateX(${drag.dx}px)`;
	});
	const endDrag = (e) => {
		if (!drag || e.pointerId !== drag.id) return;
		const d = drag;
		drag = null;
		if (!d.active) return;
		side.style.transition = '';
		side.style.transform = ''; // the CSS transition carries it from here to open or closed
		if (d.dx < -side.offsetWidth * 0.3 || d.v < -0.4) setDrawer(false);
	};
	side.addEventListener('pointerup', endDrag);
	side.addEventListener('pointercancel', endDrag);

	// ---------- the "More" menu ----------
	function closeMenu() {
		els['more-pop'].classList.add('hidden');
		els['more-btn'].setAttribute('aria-expanded', 'false');
	}
	els['more-btn'].addEventListener('click', (e) => {
		e.stopPropagation();
		const open = els['more-pop'].classList.contains('hidden');
		els['more-pop'].classList.toggle('hidden', !open);
		els['more-btn'].setAttribute('aria-expanded', String(open));
	});
	els['more-pop'].addEventListener('click', (e) => {
		e.stopPropagation();
		const b = e.target.closest('button[data-fmt]');
		if (b) {
			closeMenu();
			runAction(b.dataset.fmt);
		}
	});
	document.addEventListener('click', closeMenu);

	els['font-down'].addEventListener('click', () => { prefs.font = Math.max(13, prefs.font - 1); applyPrefs(); });
	els['font-up'].addEventListener('click', () => { prefs.font = Math.min(24, prefs.font + 1); applyPrefs(); });
	els.wide.addEventListener('change', () => { prefs.wide = els.wide.checked; applyPrefs(); });
	els.serif.addEventListener('change', () => { prefs.serif = els.serif.checked; applyPrefs(); });

	// ---------- snippets ----------
	function renderSnippetList() {
		const add = el('li');
		const addBtn = el('button', `item item-new${selectedSnippet === 'new' ? ' is-active' : ''}`);
		addBtn.type = 'button';
		addBtn.append(icon('plus', 16), el('span', null, 'New snippet'));
		addBtn.addEventListener('click', () => openSnippet('new'));
		add.append(addBtn);
		els.list.append(add);
		for (const sn of snippets) {
			const li = el('li');
			const btn = el('button', `item${sn.id === selectedSnippet ? ' is-active' : ''}`);
			btn.type = 'button';
			btn.append(el('div', 'item-row', ''), el('div', 'item-preview', sn.body.replace(/\s+/g, ' ').slice(0, 140)));
			btn.firstChild.append(el('span', 'item-title', `{{${sn.code}}}`));
			btn.addEventListener('click', () => openSnippet(sn.id));
			li.append(btn);
			els.list.append(li);
		}
		els['list-empty'].classList.add('hidden');
	}

	function openSnippet(id) {
		selectedSnippet = id;
		renderList();
		renderSnippetEditor();
		els['snip-code'].focus();
	}

	function renderSnippetEditor() {
		showPane('snippets');
		const sn = snippets.find((x) => x.id === selectedSnippet);
		els['snip-code'].value = sn?.code || '';
		els['snip-body'].value = sn?.body || '';
		els['snip-delete'].classList.toggle('hidden', !sn);
		els['snip-copy'].classList.toggle('hidden', !sn);
	}

	els['snip-code'].addEventListener('input', () => {
		const code = store.toCode(els['snip-code'].value) || 'review';
		document.getElementById('snip-code-example').textContent = `{{${code}}}`;
	});
	els['snip-save'].addEventListener('click', async () => {
		const body = els['snip-body'].value;
		if (!body.trim()) return toast('Write the prompt first');
		let saved;
		try {
			saved = await store.saveSnippet({ id: snippets.find((x) => x.id === selectedSnippet)?.id, code: els['snip-code'].value, body });
		} catch (err) {
			return toast(err.message || 'Could not save the snippet'); // empty or already-used code
		}
		selectedSnippet = saved.id;
		els['snip-code'].value = saved.code;
		toast(`Saved. Type {{${saved.code}}} in a message to use it.`, { ms: 4000 });
	});
	els['snip-copy'].addEventListener('click', async () => toast((await copyText(els['snip-body'].value)) ? 'Copied' : 'Copy failed'));
	els['snip-delete'].addEventListener('click', async () => {
		const sn = snippets.find((x) => x.id === selectedSnippet);
		if (!sn) return;
		selectedSnippet = null;
		await store.deleteSnippet(sn.id);
		toast('Snippet deleted', { undo: () => store.saveSnippet(sn) });
	});

	// ---------- settings ----------
	const toggles = () => document.querySelectorAll('input[data-setting]');
	function syncSettingsForm() {
		for (const t of toggles()) t.checked = !!settings[t.dataset.setting];
		els.retention.value = String(settings.retentionDays || 0);
		els.nudge.value = String(settings.messageNudge ?? 40);
		els['backup-nag'].value = String(settings.backupNagDays ?? 14);
		els.theme.value = ['light', 'dark'].includes(settings.theme) ? settings.theme : 'auto';
		refreshLockState();
	}
	for (const [node, key] of [[els.nudge, 'messageNudge'], [els['backup-nag'], 'backupNagDays']]) {
		node.addEventListener('change', () => store.setSettings({ [key]: Number(node.value) }));
	}
	for (const t of toggles()) t.addEventListener('change', () => store.setSettings({ [t.dataset.setting]: t.checked }));
	els.theme.addEventListener('change', () => {
		CC.theme?.apply(els.theme.value); // switch right away; the saved setting follows (and reaches the popup)
		store.setSettings({ theme: els.theme.value });
	});
	els.retention.addEventListener('change', async () => {
		const days = Number(els.retention.value);
		await store.setSettings({ retentionDays: days });
		if (days) {
			const n = await store.pruneOld(days);
			if (n) toast(`Deleted ${n} old chat${n > 1 ? 's' : ''}`);
		}
	});

	els.backup.addEventListener('click', async () => {
		const data = await store.exportAll();
		download(`zen-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data), 'application/json');
		store.setSettings({ lastBackupAt: Date.now() });
		toast(`Backed up ${data.chats.length} chats`);
	});
	els.restore.addEventListener('click', () => els['restore-file'].click());
	els['restore-file'].addEventListener('change', async () => {
		const file = els['restore-file'].files[0];
		els['restore-file'].value = '';
		if (!file) return;
		try {
			const n = await store.importAll(JSON.parse(await file.text()));
			toast(n ? `Restored ${n} items` : 'Nothing new to restore');
		} catch (e) {
			toast(e.message || 'That file could not be read');
		}
	});
	els['export-all'].addEventListener('click', () => {
		if (!chats.length) return toast('Nothing to export yet');
		download(`zen-all-chats-${new Date().toISOString().slice(0, 10)}.md`, chats.map(toMarkdown).join('\n\n---\n\n'), 'text/markdown');
		toast(`Exported ${chats.length} chats`);
	});
	els.wipe.addEventListener('click', async () => {
		if (!confirm('Delete every saved chat, snippet and draft from this browser?\n\nTip: make a backup first. This cannot be undone.')) return;
		await store.wipeAll();
		selectedId = null;
		toast('All saved data deleted');
	});

	async function refreshStorage() {
		const bytes = await store.bytesInUse();
		els.storage.textContent = !bytes ? '' : bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB used` : `${(bytes / 1048576).toFixed(1)} MB used`;
	}

	// ---------- tabs, search, keyboard ----------
	function setTab(next, { keepList = false } = {}) {
		tab = next;
		for (const [name, node] of [['all', els['tab-all']], ['starred', els['tab-starred']], ['snippets', els['tab-snippets']]]) {
			node.classList.toggle('is-active', name === next);
			node.setAttribute('aria-selected', String(name === next));
		}
		els['settings-btn'].classList.toggle('is-active', next === 'settings');
		for (const b of document.querySelectorAll('.rail-tab')) b.classList.toggle('is-active', b.dataset.tab === next);
		$('rail-settings').classList.toggle('is-active', next === 'settings');
		els.search.disabled = next === 'snippets';
		if (next === 'snippets') history.replaceState(null, '', '#snippets');
		else if (next === 'settings') history.replaceState(null, '', '#settings');
		renderTagbar();
		if (keepList) return;
		renderList();
		if (next === 'snippets') renderSnippetEditor();
		else if (next === 'settings') {
			showPane('settings');
			refreshStorage();
		} else renderChat();
	}
	els['tab-all'].addEventListener('click', () => setTab('all'));
	els['tab-starred'].addEventListener('click', () => setTab('starred'));
	els['tab-snippets'].addEventListener('click', () => setTab('snippets'));
	els['settings-btn'].addEventListener('click', () => setTab(tab === 'settings' ? 'all' : 'settings'));
	els['guide-btn'].addEventListener('click', () => {
		selectedId = null;
		history.replaceState(null, '', location.pathname);
		setTab('all');
		renderList();
		renderChat();
		els.reader.scrollTo({ top: 0 });
		els.app.classList.add('is-reading');
	});
	els['settings-back'].addEventListener('click', () => setTab('all'));
	els['snip-back'].addEventListener('click', () => {
		selectedSnippet = null;
		renderList();
		showPane('welcome');
	});

	for (const node of [els.sort, els.filter]) {
		node.addEventListener('change', () => {
			renderList();
			if (current() && !visibleChats().some((c) => c.id === selectedId)) {
				const first = visibleChats()[0];
				if (first) select(first.id);
			}
		});
	}

	let searchTimer = null;
	els.search.addEventListener('input', () => {
		clearTimeout(searchTimer);
		searchTimer = setTimeout(() => {
			if (tab === 'settings') setTab('all');
			renderList();
			if (current()) renderChat();
		}, 150); // wait for a pause in typing; every keystroke would rebuild the list and the open chat
	});
	els.search.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && els.search.value) {
			els.search.value = '';
			els.search.dispatchEvent(new Event('input'));
			return;
		}
		if (e.key !== 'Enter') return;
		e.preventDefault();
		if (marks.length) stepMatch(e.shiftKey ? -1 : 1);
		else if (visibleChats()[0]) select(visibleChats()[0].id);
	});

	document.addEventListener('keydown', (e) => {
		const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
		if (e.key === 'Escape') {
			closeMenu();
			els.help.classList.add('hidden');
			setDrawer(false, { animate: false });
		}
		if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
			e.preventDefault();
			document.documentElement.classList.toggle('cc-panic');
			return;
		}
		if (typing || e.ctrlKey || e.metaKey || e.altKey || !settings.shortcuts) return;
		if (e.key === '?') {
			els.help.classList.remove('hidden');
			els['help-close'].focus();
		} else if (e.key === '/') {
			e.preventDefault();
			showSidebar({ animate: false }); // search lives in the sidebar
			els.search.focus();
		} else if (e.key === 'f') {
			els.app.classList.toggle('is-focus');
		} else if (e.key === '[') {
			e.preventDefault();
			toggleSidebar({ animate: false }); // keyboard: no animation, it should feel instant
		} else if ((e.key === 'j' || e.key === 'k') && tab !== 'snippets' && tab !== 'settings') {
			const shown = visibleChats();
			const i = shown.findIndex((c) => c.id === selectedId);
			const next = shown[Math.max(0, Math.min(shown.length - 1, i + (e.key === 'j' ? 1 : -1)))];
			if (next) select(next.id);
		}
	});

	function routeFromHash() {
		let h = '';
		try {
			h = decodeURIComponent(location.hash.slice(1));
		} catch {
			/* malformed hash: just open the library */
		}
		if (h === 'snippets') setTab('snippets');
		else if (h === 'settings') setTab('settings');
		else if (h && chats.some((c) => c.id === h)) select(h);
		else return false;
		return true;
	}
	window.addEventListener('hashchange', routeFromHash);

	// ---------- guide: every feature and where to find it ----------
	function renderGuide() {
		const groups = [];
		const local = [{ group: 'Shortcuts', title: 'Hide the sidebar', where: 'Library: press [ or the sidebar button', text: 'Read with the full width. [ hides or shows the sidebar; on a narrow window it slides in over the chat.', site: 'both' }];
		for (const f of [...CC.features.FEATURES, ...local]) {
			let g = groups.find((x) => x.group === f.group);
			if (!g) groups.push((g = { group: f.group, items: [] }));
			g.items.push(f);
		}
		els.guide.replaceChildren(
			...groups.map((g) => {
				const sec = el('section', 'guide-group');
				sec.append(el('h3', null, g.group));
				for (const f of g.items) {
					const row = el('div', 'guide-item');
					const title = el('b', null, f.title);
					if (f.site !== 'both') title.append(el('span', 'guide-site', f.site === 'claude' ? 'Claude' : 'ChatGPT'));
					row.append(title, el('span', 'guide-where', f.where), el('span', 'guide-text', f.text));
					sec.append(row);
				}
				return sec;
			})
		);
	}

	// ---------- passcode lock ----------
	async function refreshLockState() {
		const on = await CC.lock.isEnabled();
		els['lock-state'].textContent = on
			? 'On. The library and the page panel are hidden until you enter the passcode. This stops casual snooping; it does not encrypt your files.'
			: 'Off. Locks the library and hides recent chats in the page panel. It stops casual snooping on a shared computer; it does not encrypt your files.';
		els['passcode-set'].textContent = on ? 'Change passcode' : 'Set passcode';
		els['passcode-remove'].disabled = !on;
		els['lock-now'].disabled = !on;
		if (on) els.autolock.value = String(await CC.lock.autoLockMinutes());
	}

	/** Show the lock screen when the lock is on and this tab is not unlocked. Returns true when locked. */
	async function enforceLock() {
		const locked = !(await CC.lock.isOpen());
		document.body.classList.toggle('is-locked', locked);
		els.lock.classList.toggle('hidden', !locked);
		if (locked && document.activeElement !== els['lock-input']) els['lock-input'].focus();
		return locked;
	}

	els['lock-form'].addEventListener('submit', async (e) => {
		e.preventDefault();
		if (await CC.lock.unlock(els['lock-input'].value)) {
			els['lock-input'].value = '';
			els['lock-error'].textContent = '';
			await enforceLock();
			await load();
			if (!routeFromHash() && chats.length && !isNarrow()) select(chats[0].id);
		} else {
			els['lock-error'].textContent = 'That passcode is not right.';
			els['lock-input'].select();
		}
	});

	els['passcode-set'].addEventListener('click', async () => {
		const next = els['passcode-new'].value;
		if ((await CC.lock.isEnabled()) && !(await CC.lock.verify(els['passcode-current'].value))) return toast('Enter your current passcode first');
		try {
			await CC.lock.enable(next, Number(els.autolock.value));
			els['passcode-new'].value = els['passcode-current'].value = '';
			toast('Passcode set');
		} catch (err) {
			toast(err.message || 'Could not set the passcode');
		}
		refreshLockState();
	});
	els['passcode-remove'].addEventListener('click', async () => {
		const ok = await CC.lock.disable(els['passcode-current'].value);
		els['passcode-current'].value = '';
		toast(ok ? 'Passcode removed' : 'Enter your current passcode first');
		refreshLockState();
	});
	els['lock-now'].addEventListener('click', async () => {
		CC.lock.lockNow();
		await enforceLock();
	});
	els.autolock.addEventListener('change', async () => {
		if (!(await CC.lock.setAutoLock(Number(els.autolock.value), els['passcode-current'].value))) toast('Enter your current passcode to change this');
		refreshLockState();
	});
	els['help-close'].addEventListener('click', () => els.help.classList.add('hidden'));

	// keep the session alive while the user is active; lock again when idle time runs out
	let lastTouch = 0;
	for (const type of ['pointerdown', 'keydown']) {
		document.addEventListener(type, () => {
			if (Date.now() - lastTouch > 10000) {
				lastTouch = Date.now();
				CC.lock.touch();
			}
		}, true);
	}
	setInterval(enforceLock, 15000);

	store.onChange(async (changes) => {
		// Typing in a chat tab rewrites the unsent-message draft every second or so; that is not a library change.
		if (Object.keys(changes || {}).every((k) => k === 'cc_draft' || k === 'cc_pending' || k === 'cc_deleted')) return;
		await load();
		refreshStorage();
	});

	(async () => {
		CC.icons.hydrate();
		renderGuide();
		applyPrefs();
		if (prefs.sidebar === 'collapsed') withoutMotion(() => els.app.classList.add('is-collapsed'));
		syncSideLabels();
		await store.repairIndex().catch(() => {}); // heals an index that lost entries to an old race
		await enforceLock();
		await load();
		if (settings.retentionDays) await store.pruneOld(settings.retentionDays).catch(() => {});
		refreshStorage();
		if (!document.body.classList.contains('is-locked') && !routeFromHash() && chats.length) {
			if (!isNarrow()) select(chats[0].id);
			else setDrawer(true, { animate: false }); // narrow: start on the list, like a phone
		}
	})();
})();
