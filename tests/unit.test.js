// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

// In-memory stand-in for chrome.storage.local (callback style, like Chrome).
function fakeChrome() {
	const mem = {};
	const local = {
		get(k, cb) {
			if (k === null) return cb({ ...mem });
			const keys = typeof k === 'string' ? [k] : k;
			cb(Object.fromEntries(keys.filter((x) => x in mem).map((x) => [x, structuredClone(mem[x])])));
		},
		set(o, cb) { for (const [k, v] of Object.entries(o)) mem[k] = structuredClone(v); cb?.(); },
		remove(k, cb) { [].concat(k).forEach((x) => delete mem[x]); cb?.(); },
		getBytesInUse(_k, cb) { cb(JSON.stringify(mem).length); }
	};
	return { mem, chrome: { storage: { local, onChanged: { addListener() {} } }, runtime: {} } };
}

function loadStore() {
	const { mem, chrome } = fakeChrome();
	const ctx = { chrome, globalThis: null, console, structuredClone, URL };
	ctx.globalThis = ctx;
	vm.createContext(ctx);
	vm.runInContext(read('src/core/store.js'), ctx);
	return { store: ctx.Zen.store, mem };
}

const chat = (id, title, n = 2) => ({
	id, orgId: 'o', title,
	messages: Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `msg ${i} of ${title}`, at: 1, files: [] }))
});

test('store: save, list, rename, star, delete', async () => {
	const { store } = loadStore();
	await store.putChat(chat('a', 'Alpha'));
	await store.putChat(chat('b', 'Beta'));
	let idx = await store.getIndex();
	assert.deepEqual(idx.map((m) => m.id), ['b', 'a'], 'newest first');
	assert.equal(idx[0].count, 2);
	assert.match(idx[0].preview, /msg 0/);

	await store.patchChat('a', { title: 'Renamed', starred: true });
	idx = await store.getIndex();
	assert.equal(idx.find((m) => m.id === 'a').title, 'Renamed');
	assert.equal(idx.find((m) => m.id === 'a').starred, true);

	await store.deleteChat('a');
	assert.equal((await store.getIndex()).length, 1);
	assert.equal(await store.getChat('a'), null);
	assert.equal(await store.has('b'), true);
	assert.equal(await store.has('a'), false);
});

test('store: re-saving keeps the user-edited title, star and original savedAt', async () => {
	const { store } = loadStore();
	const first = await store.putChat(chat('a', 'Generated title'));
	await store.patchChat('a', { title: 'My title', starred: true });
	const again = await store.putChat(chat('a', 'Generated title', 6), { keepTitle: true });
	assert.equal(again.title, 'My title');
	assert.equal(again.starred, true);
	assert.equal(again.savedAt, first.savedAt);
	assert.equal(again.messages.length, 6);
	assert.equal((await store.getIndex()).length, 1, 'no duplicate index entry');
});

test('store: settings default and merge', async () => {
	const { store } = loadStore();
	assert.equal((await store.getSettings()).autoSave, false);
	assert.equal((await store.getSettings()).showTokens, true);
	await store.setSettings({ autoSave: true });
	const s = await store.getSettings();
	assert.equal(s.autoSave, true);
	assert.equal(s.showUsage, true, 'untouched keys keep defaults');
});

test('store: backup then restore into an empty library; newer copy wins; junk is rejected', async () => {
	const a = loadStore();
	await a.store.putChat(chat('x', 'X'));
	await a.store.putChat(chat('y', 'Y'));
	const backup = JSON.parse(JSON.stringify(await a.store.exportAll()));

	const b = loadStore();
	assert.equal(await b.store.importAll(backup), 2);
	assert.equal((await b.store.getIndex()).length, 2);
	assert.equal(await b.store.importAll(backup), 0, 'importing the same data is a no-op');

	await assert.rejects(() => b.store.importAll({ hello: 1 }), /not a zen backup/i);
	await assert.rejects(() => b.store.importAll(null));

	// hostile / malformed entries are skipped or coerced, never stored raw
	const n = await b.store.importAll({ app: 'cairn', chats: [{ id: 5 }, { id: 'z', messages: [{ role: 'weird', text: 42 }] }, null] });
	assert.equal(n, 1);
	const z = await b.store.getChat('z');
	assert.equal(z.messages[0].role, 'assistant');
	assert.equal(z.messages[0].text, '42');
});

test('store: tags survive re-saves and sync; snippets CRUD; backup carries both', async () => {
	const { store } = loadStore();
	await store.putChat(chat('a', 'A'));
	await store.patchChat('a', { tags: ['work', 'ideas'] });
	await store.putChat(chat('a', 'A', 8), { keepTitle: true }); // what a live sync does
	const after = await store.getChat('a');
	assert.deepEqual(Array.from(after.tags), ['work', 'ideas'], 'live sync must not wipe tags');
	assert.equal(after.messages.length, 8);
	assert.deepEqual(Array.from((await store.getIndex())[0].tags), ['work', 'ideas']);

	const sn = await store.saveSnippet({ code: '  Explain Simply  ', body: 'Explain like I am new' });
	assert.equal(sn.code, 'explain-simply', 'codes are lower-cased and made safe to type');
	await store.saveSnippet({ id: sn.id, code: 'explain-simply', body: 'v2' });
	assert.equal((await store.getSnippets()).length, 1, 'same id updates in place');
	assert.equal((await store.getSnippets())[0].body, 'v2');
	await assert.rejects(() => store.saveSnippet({ code: '', body: 'x' }), /code/i, 'a snippet needs a code');

	const backup = JSON.parse(JSON.stringify(await store.exportAll()));
	const other = loadStore();
	assert.ok((await other.store.importAll(backup)) >= 2);
	assert.deepEqual(Array.from((await other.store.getChat('a')).tags), ['work', 'ideas']);
	assert.equal((await other.store.getSnippets()).length, 1);

	await store.deleteSnippet(sn.id);
	assert.equal((await store.getSnippets()).length, 0);
});

test('store: notes survive live sync; auto-delete spares starred and recent; wipe clears everything', async () => {
	const { store } = loadStore();
	await store.putChat(chat('keep', 'Recent'));
	await store.putChat(chat('old', 'Old'));
	await store.putChat(chat('oldstar', 'Old but starred'));
	await store.patchChat('keep', { note: 'why I saved this' });
	await store.putChat(chat('keep', 'Recent', 6), { keepTitle: true });
	assert.equal((await store.getChat('keep')).note, 'why I saved this', 'live sync must not wipe the note');

	const longAgo = Date.now() - 100 * 86400e3;
	await store.patchChat('old', { updatedAt: longAgo });
	await store.patchChat('oldstar', { updatedAt: longAgo, starred: true });
	assert.equal(await store.pruneOld(0), 0, '0 means never');
	assert.equal(await store.pruneOld(30), 1);
	assert.equal(await store.getChat('old'), null, 'old unstarred chat removed');
	assert.ok(await store.getChat('oldstar'), 'starred chat kept');
	assert.ok(await store.getChat('keep'), 'recent chat kept');
	assert.deepEqual((await store.getIndex()).map((m) => m.id).sort(), ['keep', 'oldstar']);

	await store.setDraft('half-written message');
	assert.equal((await store.getDraft()).text, 'half-written message');
	await store.clearDraft();
	assert.equal(await store.getDraft(), null);

	await store.setDraft('x');
	await store.saveSnippet({ code: 't', body: 'b' });
	await store.wipeAll();
	assert.equal((await store.getIndex()).length, 0);
	assert.equal((await store.getSnippets()).length, 0);
	assert.equal(await store.getDraft(), null);
	assert.equal(await store.getChat('keep'), null);
	assert.equal((await store.getSettings()).showTokens, true, 'settings are not wiped');
});

test('store: new settings have safe defaults (private by default)', async () => {
	const { store } = loadStore();
	const s = await store.getSettings();
	assert.equal(s.autoSave, false, 'incognito chats are never saved unless you choose');
	assert.equal(s.blurPrivate, false);
	assert.equal(s.retentionDays, 0, 'nothing deleted unless you choose');
	assert.equal(s.usageAlerts, true);
	assert.equal(s.draftRescue, true);
});

test('store: change listener covers chats, settings and snippets', () => {
	const src = read('src/core/store.js');
	for (const key of ['INDEX_KEY', 'SETTINGS_KEY', 'SNIPPETS_KEY', 'DRAFT_KEY', 'CHAT_PREFIX']) {
		assert.ok(new RegExp(`onChanged[\\s\\S]*${key}`).test(src), `onChange ignores ${key}`);
	}
});

test('store: formatAgo', () => {
	const { store } = loadStore();
	assert.equal(store.formatAgo(Date.now()), 'just now');
	assert.equal(store.formatAgo(Date.now() - 5 * 60e3), '5m ago');
	assert.equal(store.formatAgo(Date.now() - 3 * 3600e3), '3h ago');
	assert.equal(store.formatAgo(Date.now() - 2 * 86400e3), '2d ago');
});

test('store: overlapping saves never lose an index entry (serialised writes)', async () => {
	const { store } = loadStore();
	await Promise.all(['a', 'b', 'c', 'd', 'e'].map((id) => store.putChat(chat(id, 'T' + id))));
	assert.equal((await store.getIndex()).length, 5);
	await Promise.all([store.patchChat('a', { starred: true }), store.putChat(chat('f', 'Tf')), store.deleteChat('b'), store.putChat(chat('c', 'Tc2'))]);
	const ids = (await store.getIndex()).map((m) => m.id).sort();
	assert.deepEqual(ids, ['a', 'c', 'd', 'e', 'f']);
});

test('store: repairIndex heals an index that lost entries', async () => {
	const { store, mem } = loadStore();
	await store.putChat(chat('a', 'A')); await store.putChat(chat('b', 'B'));
	mem.cc_chats_index = mem.cc_chats_index.filter((m) => m.id === 'a');
	assert.equal(await store.repairIndex(), 1);
	assert.deepEqual((await store.getIndex()).map((m) => m.id).sort(), ['a', 'b']);
});

test('store: a deleted chat is not resurrected by auto-sync, but an explicit save restores it', async () => {
	const { store } = loadStore();
	await store.putChat(chat('a', 'A'));
	await store.deleteChat('a');
	assert.equal(await store.putChat(chat('a', 'A'), { auto: true }), null);
	assert.equal((await store.getIndex()).length, 0);
	assert.ok(await store.putChat(chat('a', 'A again')));
	assert.equal((await store.getIndex()).length, 1);
	assert.ok(await store.putChat(chat('a', 'A again'), { auto: true }), 'tombstone cleared by the explicit save');
});

test('store: restore keeps notes and survives junk messages', async () => {
	const { store } = loadStore();
	const n = await store.importAll({ app: 'cairn', version: 2, chats: [{ id: 'x', title: 'X', note: 'remember', messages: [null, 5, { role: 'user', text: 'hi' }] }] });
	assert.equal(n, 1);
	const c = await store.getChat('x');
	assert.equal(c.note, 'remember');
	assert.equal(c.messages.length, 1);
});

// ---- site adapters ----
function loadSite(site, { search = '' } = {}) {
	const ctx = { console, chrome: fakeChrome().chrome, structuredClone, URL, location: { search, pathname: '/' }, document: { querySelector: () => null, querySelectorAll: () => [], cookie: '' } };
	ctx.globalThis = ctx;
	vm.createContext(ctx);
	const files = ['src/core/tokens.js', ...(site === 'claude' ? ['src/sites/claude/constants.js'] : []), `src/sites/${site}/adapter.js`];
	for (const f of files) vm.runInContext(read(f), ctx);
	return ctx.Zen.site;
}
const ROOT_ID = '00000000-0000-4000-8000-000000000000';

test('claude: follows the current branch only, skips thinking, keeps artifacts and files', () => {
	const out = loadSite('claude').parseChat({
		uuid: 'u1', name: '', current_leaf_message_uuid: 'b',
		chat_messages: [
			{ uuid: 'a', parent_message_uuid: ROOT_ID, sender: 'human', created_at: '2026-10-16T10:00:00Z', content: [{ type: 'text', text: 'Write a haiku' }], attachments: [{ file_name: 'x.pdf' }], files_v2: [{ file_name: 'x.pdf' }, { file_name: 'y.png' }] },
			{ uuid: 'b', parent_message_uuid: 'a', sender: 'assistant', created_at: '2026-10-16T10:00:05Z', content: [{ type: 'thinking', thinking: 'secret' }, { type: 'text', text: 'Rain' }, { type: 'tool_use', name: 'artifacts', input: { title: 'Poem', language: 'txt', content: 'line' } }, { type: 'tool_use', name: 'web_search', input: { q: 1 } }] },
			{ uuid: 'c', parent_message_uuid: 'a', sender: 'assistant', content: [{ type: 'text', text: 'other branch' }] }
		]
	});
	assert.equal(out.id, 'u1');
	assert.equal(out.site, 'claude');
	assert.equal(out.title, 'Write a haiku', 'falls back to first user message');
	assert.equal(out.messages.length, 2);
	assert.deepEqual(Array.from(out.messages[0].files), ['x.pdf', 'y.png'], 'file names de-duplicated');
	assert.ok(!out.messages[1].text.includes('secret'), 'thinking is not saved');
	assert.ok(!out.messages[1].text.includes('other branch'));
	assert.match(out.messages[1].text, /```txt\nline\n```/);
	assert.equal(out.messages[0].at, Date.parse('2026-10-16T10:00:00Z'));
});

test('claude: title, legacy `text` field, empty chats and non-conversations', () => {
	const site = loadSite('claude');
	const out = site.parseChat({ uuid: 'u', name: ' Named ', chat_messages: [{ uuid: 'a', parent_message_uuid: ROOT_ID, sender: 'human', text: 'legacy body' }] });
	assert.equal(out.title, 'Named');
	assert.equal(out.messages[0].text, 'legacy body');
	assert.equal(site.parseChat({ uuid: 'u', chat_messages: [] }).messages.length, 0);
	assert.equal(site.parseChat({ uuid: 'u', chat_messages: [] }).title, 'Incognito chat');
	assert.equal(site.parseChat({ error: 'nope' }), null);
	assert.equal(site.parseChat(null), null);
});

test('claude: page detection and metrics', () => {
	const site = loadSite('claude', { search: '?incognito' });
	assert.equal(site.isTemporary(), true);
	assert.equal(loadSite('claude').isTemporary(), false);
	assert.equal(site.conversationIdFromPath('/chat/abc-123'), 'abc-123');
	assert.equal(site.conversationIdFromPath('/new'), null);
	const m = site.metrics({ uuid: 'u', current_leaf_message_uuid: 'b', chat_messages: [
		{ uuid: 'a', parent_message_uuid: ROOT_ID, sender: 'human', content: [{ type: 'text', text: 'hi' }] },
		{ uuid: 'b', parent_message_uuid: 'a', sender: 'assistant', created_at: '2026-10-16T10:00:00Z', content: [{ type: 'text', text: 'hello' }] }
	] });
	assert.equal(m.cachedUntil, Date.parse('2026-10-16T10:00:00Z') + 5 * 60e3, 'cache window follows the last reply');
});

const gptChat = () => ({
	conversation_id: 'c-1234abcd', title: 'Trip plan', current_node: 'n4',
	mapping: {
		root: { id: 'root', parent: null, message: null },
		n1: { id: 'n1', parent: 'root', message: { author: { role: 'system' }, content: { content_type: 'text', parts: [''] }, metadata: { is_visually_hidden_from_conversation: true } } },
		n2: { id: 'n2', parent: 'n1', message: { author: { role: 'user' }, create_time: 1760000000, content: { content_type: 'text', parts: ['Plan a trip'] }, metadata: { attachments: [{ name: 'map.png' }] } } },
		tool: { id: 'tool', parent: 'n2', message: { author: { role: 'assistant' }, recipient: 'browser', content: { content_type: 'code', text: 'search()' } } },
		n3: { id: 'n3', parent: 'tool', message: { author: { role: 'assistant' }, recipient: 'all', create_time: 1760000005, metadata: { model_slug: 'gpt-5' }, content: { content_type: 'text', parts: ['Go to Lisbonciteturn0search0.'] } } },
		n4: { id: 'n4', parent: 'n3', message: { author: { role: 'assistant' }, recipient: 'all', create_time: 1760000009, metadata: { model_slug: 'gpt-5-thinking' }, content: { content_type: 'code', language: 'python', text: 'print(1)' } } },
		other: { id: 'other', parent: 'n2', message: { author: { role: 'assistant' }, recipient: 'all', content: { content_type: 'text', parts: ['discarded regeneration'] } } }
	}
});

test('chatgpt: follows current_node, hides tool and system messages, strips citation markers', () => {
	const out = loadSite('chatgpt').parseChat(gptChat());
	assert.equal(out.id, 'c-1234abcd');
	assert.equal(out.site, 'chatgpt');
	assert.equal(out.title, 'Trip plan');
	assert.deepEqual(Array.from(out.messages, (m) => m.role), ['user', 'assistant', 'assistant']);
	assert.equal(out.messages[1].text, 'Go to Lisbon.');
	assert.match(out.messages[2].text, /^```python\nprint\(1\)\n```$/);
	assert.deepEqual(Array.from(out.messages[0].files), ['map.png']);
	assert.equal(out.messages[0].at, 1760000000000);
	assert.equal(out.messages[1].model, 'gpt-5');
	assert.equal(out.model, 'gpt-5-thinking', 'chat model is the latest answering model');
	assert.ok(!JSON.stringify(out).includes('discarded regeneration'));
});

test('chatgpt: tolerates junk, loops and missing fields; page detection', () => {
	const site = loadSite('chatgpt');
	assert.equal(site.parseChat(null), null);
	assert.equal(site.parseChat({ conversation_id: 'x' }), null);
	const loop = { conversation_id: 'x', current_node: 'a', mapping: { a: { id: 'a', parent: 'b', message: { author: { role: 'user' }, content: { parts: ['q'] } } }, b: { id: 'b', parent: 'a', message: null } } };
	assert.equal(site.parseChat(loop).messages.length, 1, 'a cyclic mapping terminates');
	assert.equal(site.parseChat({ conversation_id: 'x', title: '', mapping: {} }).title, 'Temporary chat');
	assert.equal(site.conversationIdFromPath('/c/0a1b2c3d-1111-2222-3333-444455556666'), '0a1b2c3d-1111-2222-3333-444455556666');
	assert.equal(site.conversationIdFromPath('/g/g-abc/c/0a1b2c3d-1111'), '0a1b2c3d-1111');
	assert.equal(site.conversationIdFromPath('/'), null);
	assert.equal(site.isTemporary(), false);
	assert.equal(loadSite('chatgpt', { search: '?temporary-chat=true' }).isTemporary(), true);
	assert.equal(site.metrics(gptChat()).cachedUntil, null, 'no cache timer on ChatGPT');
});

// ---- page-world bridge: the real core.js + chatgpt/bridge.js against a fake fetch, over a private port ----
function loadBridge() {
	const calls = [];
	const sse = (frames) => new Response(new ReadableStream({ start(c) { for (const f of frames) c.enqueue(new TextEncoder().encode(`data: ${f}\n\n`)); c.close(); } }), { headers: { 'content-type': 'text/event-stream' } });
	const win = { listeners: {}, addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }, dispatchEvent() {}, postMessage() {} };
	win.fetch = async function (url, opts = {}) {
		if (this !== win) throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation"); // like a real browser
		calls.push({ url: String(url), headers: opts.headers });
		if (String(url).endsWith('/backend-api/conversation') && opts.method === 'POST') return sse(['{"v":{"conversation_id":"c-9999aaaa"}}', '[DONE]']);
		return new Response(JSON.stringify(gptChat()), { headers: { 'content-type': 'application/json' } });
	};
	const ctx = { window: win, history: { pushState() {}, replaceState() {} }, location: { href: 'https://chatgpt.com/', origin: 'https://chatgpt.com' }, CustomEvent: class {}, structuredClone, Request, Headers, URL, TextDecoder, TextEncoder, crypto: globalThis.crypto, setTimeout, Response, console };
	ctx.globalThis = ctx;
	vm.createContext(ctx);
	vm.runInContext(read('src/injected/core.js'), ctx);
	vm.runInContext(read('src/sites/chatgpt/bridge.js'), ctx);
	const connect = (ch) => { for (const f of win.listeners.message) f({ source: win, data: { cc: 'Zen', type: 'cc:hello' }, ports: [ch.port2] }); };
	return { win, calls, connect };
}
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

test('chatgpt bridge: reports id, temporary flag and end of stream over the private port', async () => {
	const { win, connect } = loadBridge();
	const ch = new MessageChannel();
	const got = [];
	ch.port1.onmessage = (e) => got.push(e.data);

	// events that happen before the content script connects are kept and delivered afterwards
	const res = await win.fetch('https://chatgpt.com/backend-api/conversation', { method: 'POST', headers: { Authorization: 'Bearer tok', 'OAI-Device-Id': 'dev1' }, body: JSON.stringify({ history_and_training_disabled: true }) });
	await res.text();
	await settle();
	assert.equal(got.length, 0, 'nothing is sent before the handshake');
	connect(ch);
	await settle();
	assert.deepEqual(got.map((m) => m.type), ['cc:ready', 'cc:generation_start', 'cc:generation_start', 'cc:generation_end']);
	assert.equal(got[1].payload.temporary, true);
	assert.equal(got[1].payload.conversationId, null);
	assert.equal(got[2].payload.conversationId, 'c-9999aaaa', 'id learned from the stream');
	assert.equal(got[3].payload.conversationId, 'c-9999aaaa');
	ch.port1.close();
});

test('chatgpt bridge: re-reads a chat with the page\'s own headers; ignores forged or repeated handshakes', async () => {
	const { win, calls, connect } = loadBridge();
	const ch = new MessageChannel();
	const got = [];
	ch.port1.onmessage = (e) => got.push(e.data);
	await (await win.fetch('https://chatgpt.com/backend-api/conversation', { method: 'POST', headers: { Authorization: 'Bearer tok', 'OAI-Device-Id': 'dev1' }, body: '{}' })).text();
	connect(ch);

	// a second "hello" (e.g. from a script on the page) must not replace the port
	const evil = new MessageChannel();
	const evilGot = [];
	evil.port1.onmessage = (e) => evilGot.push(e.data);
	connect(evil);
	// a hello without a port is ignored
	for (const f of win.listeners.message) f({ source: win, data: { cc: 'Zen', type: 'cc:hello' }, ports: [] });
	await settle();
	assert.equal(evilGot.length, 0, 'second handshake is ignored');

	got.length = 0;
	ch.port1.postMessage({ type: 'cc:request', requestId: 'r1', kind: 'conversation', payload: { conversationId: 'c-9999aaaa' } });
	ch.port1.postMessage({ type: 'cc:request', requestId: 'r2', kind: 'nope', payload: {} });
	await settle(80);
	const read1 = calls.find((c) => c.url.endsWith('/backend-api/conversation/c-9999aaaa'));
	assert.equal(read1.headers.Authorization, 'Bearer tok', 'reuses the page\'s Authorization header');
	assert.equal(read1.headers['OAI-Device-Id'], 'dev1', 'and its other identifying headers');
	assert.ok(got.some((m) => m.type === 'cc:response' && m.ok && m.requestId === 'r1'));
	assert.ok(got.some((m) => m.type === 'cc:conversation' && m.payload.conversationId === 'c-9999aaaa'));
	assert.ok(!got.some((m) => m.requestId === 'r2'), 'unknown request kinds are dropped');
	ch.port1.close(); evil.port1.close();
});

function loadClaudeBridge({ readStatus = 200, streams = {}, ndjson = {} } = {}) {
	const calls = [];
	const sse = (frames) => new Response(new ReadableStream({ start(c) { for (const f of frames) c.enqueue(new TextEncoder().encode(`data: ${f}\n\n`)); c.close(); } }), { headers: { 'content-type': 'text/event-stream' } });
	const win = { listeners: {}, addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }, dispatchEvent() {}, postMessage() {} };
	const ORG = 'https://claude.ai/api/organizations/org-7/chat_conversations';
	win.fetch = async function (url, opts = {}) {
		if (this !== win) throw new TypeError('Illegal invocation');
		url = url instanceof Request ? url.url : String(url); // like real fetch, which reads a Request's address
		if (!opts.method && arguments[0] instanceof Request) opts = { method: arguments[0].method };
		calls.push({ url, method: opts.method || 'GET' });
		if (url === ORG && opts.method === 'POST') return new Response(JSON.stringify({ uuid: 'conv-new-1', is_temporary: true }), { headers: { 'content-type': 'application/json' } });
		for (const [re, frames] of Object.entries(streams)) if (new RegExp(re).test(url)) return sse(frames);
		for (const [re, lines] of Object.entries(ndjson)) if (new RegExp(re).test(url)) return new Response(new ReadableStream({ start(c) { for (const l of lines) c.enqueue(new TextEncoder().encode(l + '\n')); c.close(); } }), { headers: { 'content-type': 'application/x-ndjson' } });
		if (/\/completion$/.test(url)) return sse(['{"type":"message_start"}', '{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello "}}', '{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"there."}}', '{"type":"message_limit","message_limit":{"windows":{}}}', '{"type":"message_stop"}']);
		return new Response('{}', { status: readStatus, headers: { 'content-type': 'application/json' } });
	};
	const ctx = { window: win, history: { pushState() {}, replaceState() {} }, location: { href: 'https://claude.ai/new?incognito', origin: 'https://claude.ai' }, CustomEvent: class {}, structuredClone, Request, Headers, URL, TextDecoder, TextEncoder, setTimeout, Response, console };
	ctx.globalThis = ctx;
	vm.createContext(ctx);
	vm.runInContext(read('src/injected/core.js'), ctx);
	vm.runInContext(read('src/sites/claude/bridge.js'), ctx);
	const ch = new MessageChannel();
	const got = [];
	ch.port1.onmessage = (e) => got.push(e.data);
	for (const f of win.listeners.message) f({ source: win, data: { cc: 'Zen', type: 'cc:hello' }, ports: [ch.port2] });
	return { win, calls, got, ch, ORG };
}

test('claude bridge: learns the chat id when the conversation is created, marked private', async () => {
	const { win, got, ch, ORG } = loadClaudeBridge();
	await (await win.fetch(ORG, { method: 'POST', body: JSON.stringify({ uuid: 'x', name: '', is_temporary: true }) })).text();
	await settle(60);
	const start = got.find((m) => m.type === 'cc:generation_start');
	assert.ok(start, 'an id event is sent before any reply streams');
	assert.equal(start.payload.conversationId, 'conv-new-1');
	assert.equal(start.payload.orgId, 'org-7');
	assert.equal(start.payload.temporary, true);
	ch.port1.close();
});

test('claude bridge: each turn (prompt + streamed reply) is reported so a chat can be saved without re-reading it', async () => {
	const { win, got, ch, ORG } = loadClaudeBridge();
	const res = await win.fetch(`${ORG}/conv-new-1/completion`, { method: 'POST', body: JSON.stringify({ prompt: 'Say hello', attachments: [{ file_name: 'notes.txt' }] }) });
	await res.text();
	await settle(80);
	const turn = got.find((m) => m.type === 'cc:turn');
	assert.ok(turn, 'a turn event is sent at the end of the stream');
	assert.equal(turn.payload.conversationId, 'conv-new-1');
	assert.equal(turn.payload.prompt, 'Say hello');
	assert.equal(turn.payload.reply, 'Hello there.');
	assert.deepEqual(turn.payload.files, ['notes.txt']);
	const order = got.map((m) => m.type).filter((t) => /turn|generation_end/.test(t));
	assert.deepEqual(order, ['cc:turn', 'cc:generation_end'], 'the turn arrives before the end-of-stream sync');
	assert.ok(got.some((m) => m.type === 'cc:message_limit'), 'usage frames still reach the content script');
	ch.port1.close();
});

test('claude bridge: a chat the site will not serve again is reported as missing', async () => {
	const { got, ch } = loadClaudeBridge({ readStatus: 404 });
	ch.port1.postMessage({ type: 'cc:request', requestId: 'r1', kind: 'conversation', payload: { orgId: 'org-7', conversationId: 'conv-new-1' } });
	await settle(80);
	assert.ok(got.some((m) => m.type === 'cc:conversation_missing' && m.payload.status === 404));
	assert.ok(got.some((m) => m.type === 'cc:response' && m.requestId === 'r1' && !m.ok), 'the request fails so the saver falls back to what it saw');
	ch.port1.close();
});

test('claude bridge: a message sent to an unknown address is still recognised by its streamed reply', async () => {
	const frames = ['{"type":"message_start","message":{"conversation_uuid":"7f1c2a9e-1111-4222-8333-944455556666"}}', '{"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi! What can I help you with today?"}}', '{"type":"message_stop"}'];
	const { win, got, ch } = loadClaudeBridge({ streams: { '/api/v2/send-message$': frames } });
	// No conversation id in the address, the body inside a Request object: the newest, least helpful shape.
	const req = new Request('https://claude.ai/api/v2/send-message', { method: 'POST', body: JSON.stringify({ text: 'hello there' }) });
	await (await win.fetch(req)).text();
	await settle(120);
	const starts = got.filter((m) => m.type === 'cc:generation_start');
	assert.ok(starts.length >= 1, 'the send is noticed');
	assert.ok(starts.some((m) => m.payload.conversationId === '7f1c2a9e-1111-4222-8333-944455556666'), 'the chat id is learned from the stream');
	const turn = got.find((m) => m.type === 'cc:turn');
	assert.ok(turn, 'the turn is reported');
	assert.equal(turn.payload.prompt, 'hello there', 'the prompt is read from inside the Request object');
	assert.equal(turn.payload.reply, 'Hi! What can I help you with today?');
	assert.ok(got.some((m) => m.type === 'cc:generation_end'));
	ch.port1.close();
});

test('claude bridge: the chat id can come from the request body', async () => {
	const { win, got, ch } = loadClaudeBridge({ streams: { '/api/organizations/org-7/messages$': ['{"type":"content_block_delta","delta":{"type":"text_delta","text":"ok"}}'] } });
	await (await win.fetch('https://claude.ai/api/organizations/org-7/messages', { method: 'POST', body: JSON.stringify({ conversation_uuid: 'conv-from-body', prompt: 'hey' }) })).text();
	await settle(120);
	const turn = got.find((m) => m.type === 'cc:turn');
	assert.ok(turn && turn.payload.conversationId === 'conv-from-body' && turn.payload.orgId === 'org-7' && turn.payload.prompt === 'hey', JSON.stringify(turn));
	ch.port1.close();
});

test('claude bridge: ordinary API posts that are not messages raise no events', async () => {
	const { win, got, ch } = loadClaudeBridge();
	await (await win.fetch('https://claude.ai/api/organizations/org-7/settings', { method: 'POST', body: '{"theme":"dark"}' })).text();
	await settle(80);
	assert.ok(!got.some((m) => /generation|turn/.test(m.type)), got.map((m) => m.type).join());
	ch.port1.close();
});

test('claude bridge: replies streamed as newline-delimited JSON are read too', async () => {
	const lines = ['{"type":"content_block_delta","delta":{"type":"text_delta","text":"Plain "}}', '{"type":"content_block_delta","delta":{"type":"text_delta","text":"lines."}}'];
	const { win, got, ch } = loadClaudeBridge({ ndjson: { '/chat_conversations/conv-nd/completion$': lines } });
	await (await win.fetch('https://claude.ai/api/organizations/org-7/chat_conversations/conv-nd/completion', { method: 'POST', body: JSON.stringify({ prompt: 'Say it plainly' }) })).text();
	await settle(120);
	const turn = got.find((m) => m.type === 'cc:turn');
	assert.ok(turn && turn.payload.reply === 'Plain lines.' && turn.payload.prompt === 'Say it plainly', JSON.stringify(turn));
	ch.port1.close();
});

// ---- markdown ----
const md = require(path.join(ROOT, 'src/pages/library/markdown.js'));

test('markdown: renders the common constructs', () => {
	const html = md.render('# T\n\n**b** *i* `c`\n\n- a\n  - b\n\n1. x\n\n```js\nlet a = 1 < 2;\n```\n\n| h |\n|---|\n| v |\n\n> q');
	for (const frag of ['<h2>T</h2>', '<strong>b</strong>', '<em>i</em>', '<code>c</code>', '<ul><li>a<ul><li>b</li></ul></li></ul>', '<ol><li>x</li></ol>', 'let a = 1 &lt; 2;', '<th>h</th>', '<blockquote>']) {
		assert.ok(html.includes(frag), `missing ${frag}\n${html}`);
	}
});

test('markdown: never emits live markup from hostile input', () => {
	const evil = [
		'<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '[x](javascript:alert(1))',
		'[x](data:text/html;base64,AAAA)', '[x](https://a.com" onclick="alert(1))', '```\n</code></pre><script>x</script>\n```',
		'| <b>a</b> |\n|---|\n| <i>b</i> |', '> <iframe src=//evil>', '**<svg onload=alert(1)>**', '`</code><img src=x onerror=alert(1)>`'
	];
	for (const input of evil) {
		const out = md.render(input);
		assert.ok(!/<(script|img|iframe|svg|b|i)[\s>]/i.test(out.replace(/<\/?(strong|em|code)>/g, '')), `live tag in: ${input}\n${out}`);
		assert.ok(!/\bhref="(javascript|data):/i.test(out), `unsafe href in: ${input}`);
		assert.ok(!/ on\w+=/i.test(out.replace(/&quot;/g, '')) || !/<[^>]+ on\w+=/i.test(out), `handler attr in: ${input}`);
	}
});

test('markdown: intraword underscores are not bold; real bold still works', () => {
	assert.equal(md.render('window.__pwn=1 and snake_case_name'), '<p>window.__pwn=1 and snake_case_name</p>');
	assert.match(md.render('this is __bold__ text'), /<strong>bold<\/strong>/);
});

test('markdown: emphasis never rewrites a link address; link text can still be formatted', () => {
	const out = md.render('[x](https://a.com/__b__/c) [**bold**](https://e.com)');
	assert.ok(out.includes('href="https://a.com/__b__/c"'), out);
	assert.ok(out.includes('<strong>bold</strong></a>'), out);
});

test('markdown: links open safely; unbalanced input does not hang or throw', () => {
	assert.match(md.render('[ok](https://example.com)'), /rel="noopener noreferrer"/);
	assert.doesNotThrow(() => md.render('```\nunclosed fence\n**bold'));
	const big = ('word '.repeat(200) + '\n\n').repeat(300);
	const t = Date.now();
	md.render(big);
	assert.ok(Date.now() - t < 1000, 'large input renders quickly');
});

test('store: a restored old backup is not pruned by retention, and restoring lifts a delete tombstone', async () => {
	const { store } = loadStore();
	const old = Date.now() - 400 * 86400e3;
	await store.putChat(chat('gone', 'Gone')); await store.deleteChat('gone');
	await store.importAll({ app: 'cairn', version: 2, chats: [{ id: 'gone', title: 'Old', savedAt: old, updatedAt: old, messages: [{ role: 'user', text: 'hi' }] }, { id: 'other', title: 'Other', updatedAt: old, messages: [{ role: 'user', text: 'yo' }] }] });
	assert.equal(await store.pruneOld(30), 0, 'just-restored chats survive the 30-day clean-up');
	assert.ok(await store.putChat(chat('gone', 'Gone again'), { auto: true }), 'auto-sync may update a chat the user restored');
});

test('store: has() trusts the chat record even if the index lost its entry', async () => {
	const { store, mem } = loadStore();
	await store.putChat(chat('a', 'A'));
	mem.cc_chats_index = [];
	assert.equal(await store.has('a'), true);
	assert.equal(await store.has('nope'), false);
});

test('store: the library-to-site hand-off expires and can be cleared', async () => {
	const { store, mem } = loadStore();
	await store.setPending({ mode: 'open', chatId: 'x', site: 'claude' });
	assert.equal((await store.getPending()).chatId, 'x');
	mem.cc_pending.at = Date.now() - 3 * 60e3;
	assert.equal(await store.getPending(), null, 'older than two minutes is ignored');
	await store.setPending({ mode: 'insert', chatId: 'y', site: 'chatgpt' });
	await store.clearPending();
	assert.equal(await store.getPending(), null);
});

test('store: restore keeps a safe https address and drops anything else', async () => {
	const { store } = loadStore();
	await store.importAll({ app: 'cairn', version: 2, chats: [
		{ id: 'u1', title: 'ok', url: 'https://claude.ai/chat/abc', messages: [{ role: 'user', text: 'a' }] },
		{ id: 'u2', title: 'bad', url: 'javascript:alert(1)', messages: [{ role: 'user', text: 'a' }] }] });
	assert.equal((await store.getChat('u1')).url, 'https://claude.ai/chat/abc');
	assert.equal((await store.getChat('u2')).url, null);
});

test('snippets: codes are unique, safe to type, and old snippets get one', async () => {
	const { store, mem } = loadStore();
	const a = await store.saveSnippet({ code: 'Review!', body: 'A' });
	assert.equal(a.code, 'review', 'odd characters become dashes and are trimmed');
	await assert.rejects(() => store.saveSnippet({ code: 'REVIEW', body: 'B' }), /already used/i);
	const b = await store.saveSnippet({ code: 'review', body: 'B', autoCode: true });
	assert.equal(b.code, 'review-2', 'auto codes pick a free one instead of failing');
	assert.equal(store.toCode('  My Great Idea  '), 'my-great-idea');
	assert.equal(store.toCode('{{x}}'), 'x');
	// snippets saved before codes existed (title only) are given one, without changing what is stored
	mem.cc_snippets = [{ id: 'old1', title: 'Explain Simply', body: 'x', updatedAt: 1 }, { id: 'old2', title: 'explain simply', body: 'y', updatedAt: 2 }, { id: 'old3', title: '???', body: 'z', updatedAt: 3 }];
	assert.deepEqual((await store.getSnippets()).map((x) => x.code), ['explain-simply', 'explain-simply-2', 'snippet']);
});

test('compose: snippet text fills in dates and variables, and finds {{code}} in a message', () => {
	const { compose } = load2('src/core/compose.js');
	assert.match(compose.expandSnippet('Today is {{date}}.'), /^Today is .*20\d\d\.$/);
	assert.equal(compose.expandSnippet('Explain {{topic}} to {{ who }}', { topic: 'mutexes' }), 'Explain mutexes to {{ who }}', 'unknown variables stay visible');
	assert.equal(compose.expandSnippet('{{constructor}}'), '{{constructor}}', 'never reads inherited properties');
	assert.deepEqual(Array.from(compose.variablesOf('a {{date}} b {{topic}} {{ who }} {{topic}}')), ['topic', 'who']);
	const codes = new Set(['review', 'fix-it']);
	assert.deepEqual({ ...compose.findCode('please {{review}} this', codes) }, { start: 7, end: 17, code: 'review' });
	assert.equal(compose.findCode('please {{ Fix-It }} now', codes).code, 'fix-it', 'spaces and capitals are forgiven');
	assert.equal(compose.findCode('{{unknown}} and {{topic}}', codes), null, 'only saved codes are replaced');
	assert.equal(compose.findCode('no braces', codes), null);
});

test('sites: registry knows both sites and only opens known https chat addresses', () => {
	const CC = load2('src/core/sites.js');
	assert.equal(CC.siteOf({ site: 'chatgpt' }).name, 'ChatGPT');
	assert.equal(CC.siteOf({}).name, 'Claude', 'chats saved before ChatGPT support are Claude chats');
	assert.equal(CC.isKnownChatUrl('https://claude.ai/chat/abc'), true);
	assert.equal(CC.isKnownChatUrl('https://chatgpt.com/c/abc'), true);
	for (const bad of ['http://claude.ai/chat/abc', 'https://evil.example/chat/abc', 'javascript:alert(1)', 'https://claude.ai.evil.example/x', '']) assert.equal(CC.isKnownChatUrl(bad), false, bad);
});
function load2(...files) {
	const ctx = { console, URL };
	ctx.globalThis = ctx;
	vm.createContext(ctx);
	for (const f of files) vm.runInContext(read(f), ctx);
	return ctx.Zen;
}

test('adapters: saved chats remember where they live', () => {
	const c = loadSite('claude').parseChat({ uuid: 'abc-1', name: 'n', chat_messages: [{ uuid: 'a', parent_message_uuid: ROOT_ID, sender: 'human', text: 'hi' }] });
	assert.equal(c.url, 'https://claude.ai/chat/abc-1');
	assert.equal(loadSite('chatgpt').parseChat(gptChat()).url, 'https://chatgpt.com/c/c-1234abcd');
});

test('markdown: odd line separators cannot freeze the page', () => {
	const t = Date.now();
	for (const input of ['# head x', '  ', 'a # b', '# ', '> q # h - l']) assert.doesNotThrow(() => md.render(input));
	assert.ok(Date.now() - t < 1000);
	assert.match(md.render('# head x'), /<h2>head<\/h2><p>x<\/p>/);
});

// ---- project hygiene ----
const SITES = { claude: ['https://claude.ai/*'], chatgpt: ['https://chatgpt.com/*', 'https://chat.openai.com/*'] };

test('manifest: valid, per site one MAIN-world bridge bundle and one isolated bundle, files exist, permissions minimal', () => {
	const m = JSON.parse(read('manifest.json'));
	assert.equal(m.manifest_version, 3);
	assert.match(m.name, /Zen/);
	assert.equal(m.host_permissions, undefined, 'no broad host permissions');
	assert.equal(m.web_accessible_resources, undefined, 'nothing is exposed to web pages');
	assert.deepEqual(m.permissions.slice().sort(), ['clipboardWrite', 'storage', 'unlimitedStorage']);
	assert.ok(Number(m.minimum_chrome_version) >= 111, 'world: MAIN content scripts need Chrome 111+');
	for (const f of [m.background.service_worker, m.action.default_popup, ...Object.values(m.icons)]) assert.ok(fs.existsSync(path.join(ROOT, f)), `missing ${f}`);
	assert.equal(m.content_scripts.length, Object.keys(SITES).length * 2);

	for (const [site, matches] of Object.entries(SITES)) {
		const main = m.content_scripts.find((c) => c.world === 'MAIN' && c.js.includes(`src/sites/${site}/bridge.js`));
		assert.ok(main, `no page-world bridge for ${site}`);
		assert.deepEqual(main.matches, matches);
		assert.equal(main.run_at, 'document_start', 'must wrap fetch before the site caches it');
		assert.deepEqual(main.js, ['src/injected/core.js', `src/sites/${site}/bridge.js`], 'core first, then the site');

		const cs = m.content_scripts.find((c) => !c.world && c.js.includes(`src/sites/${site}/adapter.js`));
		assert.ok(cs, `no bundle for ${site}`);
		assert.deepEqual(cs.matches, matches);
		for (const f of [...cs.js, ...cs.css, ...main.js]) assert.ok(fs.existsSync(path.join(ROOT, f)), `missing ${f}`);
		const other = Object.keys(SITES).filter((x) => x !== site);
		assert.ok(!cs.js.some((f) => other.some((o) => f.startsWith(`src/sites/${o}/`))), `${site} bundle loads another site's code`);
		assert.ok(!cs.js.includes('src/injected/core.js'), 'page-world code is never loaded into the isolated world');

		const at = (f) => cs.js.indexOf(f);
		assert.ok(at('src/core/store.js') < at('src/content/boot.js'));
		assert.ok(at('src/core/tokens.js') < at(`src/sites/${site}/adapter.js`), 'adapter uses CC.tokens');
		assert.ok(at(`src/sites/${site}/adapter.js`) < at('src/content/draft.js'), 'CC.site before shared UI');
		assert.ok(at('src/content/draft.js') < at('src/content/panel.js'));
		assert.ok(at('src/content/panel.js') < at('src/content/incognito.js'), 'incognito.js needs ZenPanel');
		assert.equal(at('src/content/boot.js'), cs.js.length - 1, 'boot starts everything, so it loads last');
	}
});

test('every file the extension pages reference exists', () => {
	for (const page of ['src/pages/popup/popup.html', 'src/pages/library/library.html']) {
		const dir = path.dirname(page);
		for (const [, ref] of read(page).matchAll(/(?:src|href)="([^"#]+)"/g)) {
			if (/^https?:/.test(ref)) continue;
			assert.ok(fs.existsSync(path.join(ROOT, dir, ref)), `${page} references missing ${ref}`);
		}
	}
});

test('no leftovers of the old names in shipped extension code', () => {
	for (const f of ['manifest.json', ...walk('src').filter((x) => !x.includes('/vendor/'))]) {
		const text = read(f);
		assert.ok(!/Claude Counter|ClaudeCounter/.test(text), `old name in ${f}`);
		// 'cairn' survives only as the app id of old backup files, which must still restore.
		assert.ok(!/cairn/i.test(text.replace(/\['zen', 'cairn'\]/g, '')), `old name "Cairn" in ${f}`);
	}
});

function walk(dir) {
	return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
}

test('no eval / remote code / unsafe sinks in our own code', () => {
	const own = walk('src').filter((f) => f.endsWith('.js') && !f.startsWith('src/vendor/'));
	assert.ok(own.length > 15, 'found our sources');
	for (const f of own) {
		const code = read(f);
		assert.ok(!/\beval\(|new Function\(|document\.write\(/.test(code), `${f} uses eval-like code`);
		assert.ok(!/https?:\/\/(?!claude\.ai|chatgpt\.com|chat\.openai\.com|docs\.python)[a-z0-9.-]+\//i.test(code.replace(/\/\/.*$/gm, '')), `${f} references an external host`);
	}
	// innerHTML is allowed only for the sanitising markdown renderer output
	assert.deepEqual(read('src/pages/library/library.js').match(/innerHTML/g), ['innerHTML']);
	for (const f of own.filter((x) => x !== 'src/pages/library/library.js')) assert.ok(!/innerHTML/.test(read(f)), `${f} uses innerHTML`);
});

test('folder layout: shared code never names a site; sites never reach into each other', () => {
	const shared = walk('src/core').concat(walk('src/content'), walk('src/pages'), ['src/background.js']).filter((f) => f.endsWith('.js') && f !== 'src/core/sites.js'); // sites.js is the one registry of site addresses
	for (const f of shared) {
		const code = read(f).replace(/\/\/.*$/gm, '');
		assert.ok(!/document\.querySelector\(\s*['"`][^'"`]*data-testid/.test(code), `${f} has site DOM selectors`);
		assert.ok(!/claude\.ai|chatgpt\.com|\/backend-api|chat_conversations/.test(code), `${f} knows a site's URLs`);
	}
	for (const f of walk('src/sites/claude').filter((x) => x.endsWith('.js'))) assert.ok(!/chatgpt/i.test(read(f)), `${f} mentions chatgpt`);
	for (const f of walk('src/sites/chatgpt').filter((x) => x.endsWith('.js'))) assert.ok(!/claude/i.test(read(f)), `${f} mentions claude`);
});
