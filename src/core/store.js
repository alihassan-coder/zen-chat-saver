(() => {
	'use strict';

	// Local storage for saved incognito chats. Shared by the content script,
	// the popup and the library page.
	//
	// Layout:
	//   cc_chats_index  -> [{ id, title, savedAt, updatedAt, count, preview, starred }]
	//   cc_chat_<id>    -> { id, site, orgId, title, savedAt, updatedAt, starred, messages: [...] }
	//   cc_settings     -> see DEFAULT_SETTINGS
	//   cc_snippets     -> [{ id, title, body, updatedAt }]  (reusable prompts)
	//   cc_draft        -> { text, at }                       (unsent message, for crash recovery)
	//   cc_pending      -> { mode: 'open' | 'insert', chatId, site, at }  (library -> site hand-off, see content/resume.js)

	const CC = (globalThis.Zen = globalThis.Zen || {});

	const INDEX_KEY = 'cc_chats_index';
	const CHAT_PREFIX = 'cc_chat_';
	const SETTINGS_KEY = 'cc_settings';
	const SNIPPETS_KEY = 'cc_snippets';
	const DRAFT_KEY = 'cc_draft';
	const PENDING_KEY = 'cc_pending';
	const DEFAULT_SETTINGS = Object.freeze({
		autoSave: false, // save every incognito chat without asking
		showTokens: true, // token count + cache timer in the chat header
		showUsage: true, // session / weekly usage bars
		showDraft: true, // live token estimate for the message being typed
		showBadge: true, // session % on the toolbar icon
		dockEverywhere: true, // floating Zen button on every chat (always on in incognito)
		usageAlerts: true, // heads-up at 80% / 95% of the session or weekly limit
		draftRescue: true, // keep an unsent message so a crash or reload can't lose it (never in incognito)
		sharedWarning: true, // on a new normal chat, warn that it will show in everyone's history (shared accounts)
		shortcuts: true, // single-key shortcuts in the library (/, j, k, f)
		messageNudge: 40, // suggest a fresh chat after this many messages (0 = off)
		backupNagDays: 14, // remind to back up after this many days (0 = off)
		tourSeen: false, // the Guide tab opens by itself once, the first time
		expandSnippets: true, // typing {{code}} in a message swaps in your saved snippet
		quoteButton: true, // small Quote button when you select text on the page
		accountNames: {}, // Claude organisation id -> name you gave it ("Work", "Personal")
		lastBackupAt: 0, // when the user last downloaded a backup (ms)
		blurPrivate: false, // blur titles and previews in the library until hovered
		retentionDays: 0, // delete unstarred saved chats older than this many days (0 = keep forever)
		theme: 'auto' // 'auto' follows the site (in-page) or the system (library, popup); or 'light' / 'dark'
	});

	const api = globalThis.browser || globalThis.chrome || null;
	const area = api?.storage?.local || null;
	const usesPromises = !!globalThis.browser?.storage?.local;

	function call(method, arg) {
		if (!area) return Promise.resolve({});
		if (usesPromises) return area[method](arg);
		return new Promise((resolve, reject) => {
			area[method](arg, (res) => {
				const err = globalThis.chrome?.runtime?.lastError;
				if (err) reject(new Error(err.message));
				else resolve(res);
			});
		});
	}

	const chatKey = (id) => CHAT_PREFIX + id;
	const DELETED_KEY = 'cc_deleted'; // tombstones: ids the user deleted, so auto-sync cannot bring them back

	// Every write that reads the index and writes it back goes through this queue. Without it two
	// overlapping saves each read the old index and one chat silently drops out of the list.
	// (Writes from other tabs can still interleave; repairIndex() heals that when the library opens.)
	let queue = Promise.resolve();
	function locked(fn) {
		const next = queue.then(fn, fn);
		queue = next.catch(() => {});
		return next;
	}

	function toMeta(chat) {
		const first = chat.messages.find((m) => m.role === 'user') || chat.messages[0];
		return {
			id: chat.id,
			site: chat.site || 'claude',
			title: chat.title,
			savedAt: chat.savedAt,
			updatedAt: chat.updatedAt,
			count: chat.messages.length,
			preview: (first?.text || '').replace(/\s+/g, ' ').trim().slice(0, 140),
			starred: !!chat.starred,
			tags: Array.isArray(chat.tags) ? chat.tags : [],
			restoredAt: chat.restoredAt || 0
		};
	}

	async function getIndex() {
		const data = await call('get', INDEX_KEY);
		const list = data?.[INDEX_KEY];
		return Array.isArray(list) ? list : [];
	}

	async function getChat(id) {
		const data = await call('get', chatKey(id));
		return data?.[chatKey(id)] || null;
	}

	async function getAllChats() {
		const data = await call('get', null);
		const out = [];
		for (const [k, v] of Object.entries(data || {})) {
			if (k.startsWith(CHAT_PREFIX) && v && Array.isArray(v.messages)) out.push(v);
		}
		return out;
	}

	// Asks the chat record itself, not the index: the index can briefly lose an entry when two tabs save at once.
	async function has(id) {
		if ((await getIndex()).some((m) => m.id === id)) return true;
		return !!(await getChat(id));
	}

	/** Insert or replace a chat. Keeps savedAt / starred / user-edited title of an existing entry. */
	async function putChatNow(chat, { keepTitle = false, auto = false } = {}) {
		const tombs = (await call('get', DELETED_KEY))?.[DELETED_KEY] || {};
		if (auto && tombs[chat.id]) return null; // the user deleted it; only an explicit save brings it back
		if (tombs[chat.id]) {
			delete tombs[chat.id];
			await call('set', { [DELETED_KEY]: tombs });
		}
		const index = await getIndex();
		const prev = index.find((m) => m.id === chat.id);
		const now = Date.now();
		if (prev) {
			const stored = await getChat(chat.id);
			chat = { ...chat, tags: Array.isArray(chat.tags) ? chat.tags : prev.tags || [], note: chat.note ?? stored?.note ?? '' };
		}
		const merged = {
			...chat,
			savedAt: prev?.savedAt || chat.savedAt || now,
			updatedAt: now,
			starred: prev ? prev.starred : !!chat.starred,
			tags: Array.isArray(chat.tags) ? chat.tags : prev?.tags || [],
			title: keepTitle && prev?.title ? prev.title : chat.title
		};
		const meta = toMeta(merged);
		const next = [meta, ...index.filter((m) => m.id !== chat.id)];
		await call('set', { [chatKey(chat.id)]: merged, [INDEX_KEY]: next });
		return merged;
	}

	async function patchChatNow(id, patch) {
		const chat = await getChat(id);
		if (!chat) return null;
		const merged = { ...chat, ...patch };
		const index = await getIndex();
		const next = index.map((m) => (m.id === id ? toMeta(merged) : m));
		await call('set', { [chatKey(id)]: merged, [INDEX_KEY]: next });
		return merged;
	}

	async function deleteChatNow(id) {
		const tombs = (await call('get', DELETED_KEY))?.[DELETED_KEY] || {};
		tombs[id] = Date.now();
		const newest = Object.entries(tombs).sort((a, b) => b[1] - a[1]).slice(0, 100);
		await call('set', { [DELETED_KEY]: Object.fromEntries(newest) });
		const index = await getIndex();
		await call('set', { [INDEX_KEY]: index.filter((m) => m.id !== id) });
		await call('remove', chatKey(id));
	}

	async function getSettings() {
		const data = await call('get', SETTINGS_KEY);
		return { ...DEFAULT_SETTINGS, ...(data?.[SETTINGS_KEY] || {}) };
	}

	async function setSettings(patch) {
		const next = { ...(await getSettings()), ...patch };
		await call('set', { [SETTINGS_KEY]: next });
		return next;
	}

	/** Delete unstarred chats not touched for `days` days. Returns how many were removed. */
	async function pruneOldNow(days) {
		if (!days || days < 1) return 0;
		const cutoff = Date.now() - days * 86400e3;
		const index = await getIndex();
		const doomed = index.filter((m) => !m.starred && Math.max(m.updatedAt || 0, m.restoredAt || 0) < cutoff); // a freshly restored backup is not "old"
		if (!doomed.length) return 0;
		await call('set', { [INDEX_KEY]: index.filter((m) => !doomed.includes(m)) });
		await call('remove', doomed.map((m) => chatKey(m.id)));
		return doomed.length;
	}

	/** Remove every saved chat, snippet and draft. */
	async function wipeAllNow() {
		const all = await call('get', null);
		const keys = Object.keys(all || {}).filter((k) => k.startsWith(CHAT_PREFIX) || k === INDEX_KEY || k === SNIPPETS_KEY || k === DRAFT_KEY || k === DELETED_KEY || k === PENDING_KEY);
		if (keys.length) await call('remove', keys);
	}

	// --- draft rescue ---
	// --- hand-off from the library to a chat site (open the original chat, or add a saved chat to a new one) ---
	async function getPending() {
		const p = (await call('get', PENDING_KEY))?.[PENDING_KEY];
		return p && Date.now() - p.at < 120000 ? p : null; // stale hand-offs are ignored
	}
	async function setPending(p) {
		await call('set', { [PENDING_KEY]: { ...p, at: Date.now() } });
	}
	async function clearPending() {
		await call('remove', PENDING_KEY);
	}

	async function getDraft() {
		const data = await call('get', DRAFT_KEY);
		return data?.[DRAFT_KEY] || null;
	}
	async function setDraft(text, site = null) {
		await call('set', { [DRAFT_KEY]: { text: String(text).slice(0, 50000), at: Date.now(), site } });
	}
	async function clearDraft() {
		await call('remove', DRAFT_KEY);
	}

	// --- snippets: reusable prompts ---
	/** A snippet's code is what you type between {{ and }}: lower-case letters, digits, - and _ only. */
	const toCode = (t) => String(t || '').toLowerCase().trim().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);

	/** `code` made unique among `taken` by adding -2, -3, ... */
	function uniqueCode(code, taken) {
		let out = code || 'snippet';
		for (let n = 2; taken.has(out); n++) out = `${(code || 'snippet').slice(0, 26)}-${n}`;
		return out;
	}

	async function getSnippets() {
		const data = await call('get', SNIPPETS_KEY);
		const list = Array.isArray(data?.[SNIPPETS_KEY]) ? data[SNIPPETS_KEY] : [];
		// Snippets saved before codes existed get one made from their title (stable, so it never changes under you).
		const used = new Set();
		return list.map((sn) => {
			const code = uniqueCode(toCode(sn.code || sn.title), used);
			used.add(code);
			return { ...sn, code, title: code };
		});
	}

	/** Save a snippet. `autoCode` makes a free code instead of refusing a taken one (used for "save my draft" and restores). */
	async function saveSnippetNow({ id, code, title, body, autoCode = false }) {
		const list = await getSnippets();
		const taken = new Set(list.filter((x) => x.id !== id).map((x) => x.code));
		let wanted = toCode(code || title);
		if (!wanted && !autoCode) throw new Error('Give the snippet a code, like review or explain-simply.');
		if (taken.has(wanted)) {
			if (!autoCode) throw new Error(`The code "${wanted}" is already used by another snippet. Pick a different one.`);
			wanted = uniqueCode(wanted, taken);
		}
		wanted = wanted || uniqueCode('snippet', taken);
		const snippet = {
			id: id || `s_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
			code: wanted,
			title: wanted,
			body: String(body || ''),
			updatedAt: Date.now()
		};
		await call('set', { [SNIPPETS_KEY]: [snippet, ...list.filter((x) => x.id !== snippet.id)] });
		return snippet;
	}

	async function deleteSnippetNow(id) {
		const list = await getSnippets();
		await call('set', { [SNIPPETS_KEY]: list.filter((x) => x.id !== id) });
	}

	/** Everything needed to restore the library on another machine. */
	async function exportAll() {
		const chats = await getAllChats();
		return { app: 'zen', version: 2, exportedAt: Date.now(), chats, snippets: await getSnippets() };
	}

	/** Merge a backup into the library; the newer copy of a chat wins. Returns the number imported. */
	async function importAllNow(backup) {
		if (!backup || !['zen', 'cairn'].includes(backup.app) || !Array.isArray(backup.chats)) throw new Error('Not a Zen backup file');
		let imported = 0;
		for (const c of backup.chats.slice(0, 5000)) {
			if (!c || typeof c.id !== 'string' || !Array.isArray(c.messages)) continue;
			const existing = await getChat(c.id);
			if (existing && (existing.updatedAt || 0) >= (c.updatedAt || 0)) continue;
			const index = await getIndex();
			const chat = {
				id: c.id,
				orgId: c.orgId || null,
				url: typeof c.url === 'string' && /^https:\/\//.test(c.url) ? c.url.slice(0, 500) : null,
				site: c.site === 'chatgpt' ? 'chatgpt' : 'claude',
				title: String(c.title || 'Imported chat').slice(0, 120),
				savedAt: Number(c.savedAt) || Date.now(),
				updatedAt: Number(c.updatedAt) || Date.now(),
				starred: !!c.starred,
				tags: Array.isArray(c.tags) ? c.tags.map((t) => String(t).slice(0, 30)).slice(0, 20) : [],
				model: c.model || null,
				note: String(c.note || '').slice(0, 5000),
				messages: c.messages.filter((m) => m && typeof m === 'object').slice(0, 20000).map((m) => ({
					role: m.role === 'user' ? 'user' : 'assistant',
					text: String(m.text || '').slice(0, 2000000),
					at: Number(m.at) || null,
					files: Array.isArray(m.files) ? m.files.map(String) : [],
					...(typeof m.model === 'string' ? { model: m.model.slice(0, 60) } : {})
				}))
			};
			chat.restoredAt = Date.now();
			const meta = toMeta(chat);
			await call('set', {
				[chatKey(chat.id)]: chat,
				[INDEX_KEY]: [meta, ...index.filter((m) => m.id !== chat.id)]
			});
			const tombs = (await call('get', DELETED_KEY))?.[DELETED_KEY];
			if (tombs?.[chat.id]) {
				delete tombs[chat.id]; // restoring is an explicit choice, so auto-sync may update it again
				await call('set', { [DELETED_KEY]: tombs });
			}
			imported++;
		}
		if (Array.isArray(backup.snippets)) {
			const have = new Set((await getSnippets()).map((x) => x.id));
			for (const sn of backup.snippets) {
				if (sn && typeof sn.id === 'string' && !have.has(sn.id)) {
					await saveSnippetNow({ id: sn.id, code: sn.code, title: sn.title, body: sn.body, autoCode: true });
					imported++;
				}
			}
		}
		return imported;
	}

	async function bytesInUse() {
		try {
			const n = area?.getBytesInUse ? await call('getBytesInUse', null) : 0;
			return typeof n === 'number' ? n : 0;
		} catch {
			return 0;
		}
	}

	function onChange(fn) {
		api?.storage?.onChanged?.addListener((changes, areaName) => {
			if (areaName !== 'local') return;
			if (Object.keys(changes).some((k) => k === INDEX_KEY || k === SETTINGS_KEY || k === SNIPPETS_KEY || k === DRAFT_KEY || k.startsWith(CHAT_PREFIX))) fn(changes);
		});
	}

	function openLibrary(chatId, view) {
		const rt = api?.runtime;
		if (!rt) return;
		const hash = view ? `#${view}` : chatId ? `#${encodeURIComponent(chatId)}` : '';
		if (api.tabs?.create) {
			api.tabs.create({ url: rt.getURL(`src/pages/library/library.html${hash}`) });
		} else {
			// Content scripts have no tabs API; the background script opens it.
			rt.sendMessage({ type: 'cc:open-library', chatId: chatId || null, view: view || null });
		}
	}

	function formatAgo(ms) {
		const sec = Math.floor((Date.now() - ms) / 1000);
		if (sec < 60) return 'just now';
		const min = Math.floor(sec / 60);
		if (min < 60) return `${min}m ago`;
		const hrs = Math.floor(min / 60);
		if (hrs < 24) return `${hrs}h ago`;
		const days = Math.floor(hrs / 24);
		if (days < 30) return `${days}d ago`;
		return new Date(ms).toLocaleDateString();
	}

	/** Rebuild the index from the chats actually stored (heals an index that lost entries). Returns how many were missing. */
	async function repairIndexNow() {
		const chats = await getAllChats();
		const index = await getIndex();
		const known = new Set(index.map((m) => m.id));
		const missing = chats.filter((c) => c.id && !known.has(c.id));
		const alive = new Set(chats.map((c) => c.id));
		const ghosts = index.filter((m) => !alive.has(m.id));
		if (!missing.length && !ghosts.length) return 0;
		const next = [...index.filter((m) => alive.has(m.id)), ...missing.map(toMeta)].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
		await call('set', { [INDEX_KEY]: next });
		return missing.length;
	}

	const putChat = (chat, opts) => locked(() => putChatNow(chat, opts));
	const patchChat = (id, patch) => locked(() => patchChatNow(id, patch));
	const deleteChat = (id) => locked(() => deleteChatNow(id));
	const pruneOld = (days) => locked(() => pruneOldNow(days));
	const wipeAll = () => locked(() => wipeAllNow());
	const saveSnippet = (sn) => locked(() => saveSnippetNow(sn));
	const deleteSnippet = (id) => locked(() => deleteSnippetNow(id));
	const importAll = (backup) => locked(() => importAllNow(backup));
	const repairIndex = () => locked(repairIndexNow);

	CC.store = {
		repairIndex,
		getPending, setPending, clearPending, getIndex, getChat, getAllChats, has, putChat, patchChat, deleteChat, getSnippets, saveSnippet, deleteSnippet, toCode, getDraft, setDraft, clearDraft, pruneOld, wipeAll,
		getSettings, setSettings, exportAll, importAll, bytesInUse, onChange, DEFAULT_SETTINGS, openLibrary, formatAgo
	};
})();
