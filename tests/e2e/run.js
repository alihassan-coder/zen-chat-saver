// End-to-end: the REAL built extension in a REAL Chrome (Chrome for Testing), talking to the fake claude.ai /
// chatgpt.com in mock-server.js. Needs: CHROME=<path to chrome binary>, NODE_PATH containing puppeteer-core.
// usage: node tests/e2e/run.js [path-to-extension-folder]
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const puppeteer = require('puppeteer-core');
const { start, CLAUDE_CONV, GPT_CONV } = require('./mock-server');

const EXT = path.resolve(process.argv[2] || path.join(__dirname, '../..'));
const CHROME = process.env.CHROME;
if (!CHROME) throw new Error('Set CHROME to a Chrome binary (e.g. /usr/bin/google-chrome or Chrome for Testing)');
const PORT = 8443;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, cond, note) => {
	results.push([name, !!cond, note]);
	console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${!cond && note !== undefined ? `  -> ${typeof note === 'string' ? note : JSON.stringify(note)}` : ''}`);
};
async function until(fn, ms = 8000, step = 100) {
	const end = Date.now() + ms;
	for (;;) {
		try {
			const v = await fn();
			if (v) return v;
		} catch { /* retry */ }
		if (Date.now() > end) return null;
		await sleep(step);
	}
}

(async () => {
	const certDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zen-cert-'));
	execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(certDir, 'key.pem'), '-out', path.join(certDir, 'cert.pem'),
		'-days', '2', '-subj', '/CN=claude.ai', '-addext', 'subjectAltName=DNS:claude.ai,DNS:chatgpt.com'], { stdio: 'ignore' });
	const { server, state, reset } = await start(PORT, certDir);

	const browser = await puppeteer.launch({
		executablePath: CHROME,
		headless: 'new',
		protocolTimeout: 30000,
		// Current Chrome (branded or for Testing) loads unpacked extensions over the DevTools pipe, not --load-extension.
		pipe: true,
		enableExtensions: [EXT],
		args: ['--no-sandbox', '--ignore-certificate-errors',
			`--host-resolver-rules=MAP claude.ai 127.0.0.1:${PORT}, MAP chatgpt.com 127.0.0.1:${PORT}`, '--window-size=1280,900']
	});
	// Exports and backups download into a temp folder, never the user's Downloads.
	const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zen-e2e-dl-'));
	try {
		const cdp = await browser.target().createCDPSession();
		await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir });
	} catch {
		/* older Chrome: downloads may go to the default folder */
	}
	const errors = [];
	try {
		const sw = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://'), { timeout: 15000 });
		const extId = new URL(sw.url()).host;
		check('extension loads in real Chrome and its background worker starts', !!extId, sw.url());

		// a page on the extension's own origin: reads chrome.storage and shows the library
		const ext = await browser.newPage();
		await ext.goto(`chrome-extension://${extId}/src/pages/library/library.html`);
		const store = () => ext.evaluate(() => chrome.storage.local.get(null));
		const setSetting = (patch) => ext.evaluate(async (p) => { const cur = (await chrome.storage.local.get('cc_settings')).cc_settings || {}; await chrome.storage.local.set({ cc_settings: { ...cur, ...p } }); }, patch);
		const wipe = () => ext.evaluate(() => chrome.storage.local.clear());

		const open = async (url) => {
			const page = await browser.newPage();
			await page.bringToFront();
			page.on('pageerror', (e) => errors.push(`${url}: ${e.message}`));
			if (process.env.DEBUG) page.on('console', (m) => console.log('   [page]', m.text().slice(0, 300)));
			page.on('console', (m) => { if (m.type() === 'error' && /Zen|\[Zen\]/.test(m.text())) errors.push(m.text()); });
			await page.goto(url, { waitUntil: 'load' });
			return page;
		};
		const typeIn = async (page, sel, text) => { await page.click(sel); await page.keyboard.type(text); };
		// Zen draws inside its own shadow root; `pierce/` reaches into it.
		const Z = (sel) => `pierce/${sel}`;
		// A real mouse click at the control's centre. (Puppeteer's own click refuses shadow-DOM controls:
		// its "is it covered?" check only sees the shadow host.)
		const zclick = async (page, sel) => {
			const h = await page.waitForSelector(sel, { timeout: 5000 });
			const b = await h.boundingBox();
			await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
		};
		const send = async (page, sel, text, n) => {
			await typeIn(page, sel, text);
			await page.click('#send');
			return !!(await until(() => page.evaluate((k) => window.__done >= k, n), 10000));
		};
		const chatKeys = async () => Object.keys(await store()).filter((k) => k.startsWith('cc_chat_'));

		// ================= CLAUDE: incognito chat =================
		await wipe(); reset();
		let page = await open('https://claude.ai/new?incognito');
		check('Zen button appears on claude.ai', await until(() => page.$(Z('.z-dock .z-fab'))));
		check('page-world bridge is installed in the page itself', await page.evaluate(() => !!window.__zen));
		const chip = Z('.z-chip');
		check('Save is disabled before the first message', await page.$eval(chip, (b) => b.disabled));
		await typeIn(page, '#composer', 'Write a haiku about rain');
		check('token estimate shows while typing (in the status pill)', await until(() => page.$eval(Z('.z-hud'), (n) => !n.classList.contains('z-hidden') && /draft/i.test(n.textContent))));
		await page.click('#send');
		await until(() => page.evaluate(() => window.__done >= 1), 10000);
		check('Save becomes enabled once the chat has started', await until(async () => page.$eval(chip, (b) => !b.disabled), 8000));

		await zclick(page, chip);
		check('title dialog opens', await until(() => page.$eval(Z('.z-overlay'), (o) => !o.classList.contains('z-hidden'))));
		const suggested = await page.$eval(Z('.z-overlay input'), (i) => i.value);
		check('title is suggested from the chat', suggested.length > 0, suggested);
		await page.$eval(Z('.z-overlay input'), (i) => { i.value = 'My rain haiku'; });
		await zclick(page, Z('.z-overlay .z-btn--primary'));
		const saved1 = await until(async () => (await store())[`cc_chat_${CLAUDE_CONV}`], 8000);
		check('SAVE: chat is stored with the chosen title and both messages', saved1 && saved1.title === 'My rain haiku' && saved1.messages.length === 2, saved1 && { t: saved1.title, n: saved1.messages.length });
		check('stored chat has the right text and site', saved1 && saved1.messages[0].text === 'Write a haiku about rain' && /^Reply to/.test(saved1.messages[1].text) && saved1.site === 'claude');
		check('Save chip shows the saved state', await until(() => page.$eval(chip, (b) => /Saved · 2/.test(b.textContent))), await page.$eval(chip, (b) => b.textContent));
		const idx1 = (await store()).cc_chats_index || [];
		check('library index lists exactly one chat', idx1.length === 1 && idx1[0].id === CLAUDE_CONV, idx1.length);

		check('SYNC: a second message is added to the same saved chat automatically', await (async () => {
			await send(page, '#composer', 'Make it shorter', 2);
			return !!(await until(async () => ((await store())[`cc_chat_${CLAUDE_CONV}`] || {}).messages?.length === 4, 10000));
		})(), (await store())[`cc_chat_${CLAUDE_CONV}`]?.messages?.length);
		check('still one entry, title kept', (await store()).cc_chats_index.length === 1 && (await store())[`cc_chat_${CLAUDE_CONV}`].title === 'My rain haiku');

		// panel + insert helpers on the real page
		await zclick(page, Z('.z-fab'));
		check('panel opens', await until(() => page.$eval(Z('.z-panel'), (p) => !p.classList.contains('z-hidden'))));
		const tabs = await page.$$eval(Z('.z-tab'), (b) => b.map((x) => x.textContent));
		check('panel has the four tabs', tabs.join() === 'Now,Insert,Saved,Guide', tabs);
		const clickText = (sel, re) => page.evaluate((s, r) => { const b = [...(document.querySelector('zen-root')?.shadowRoot || document).querySelectorAll(s)].find((x) => new RegExp(r).test(x.textContent)); if (b) b.click(); return !!b; }, sel, re.source);
		await clickText('.z-tab', /^Insert$/);
		await until(() => page.$(Z('.z-find input')));
		check('INSERT: last answer goes into the real message box', await clickText('.z-item', /Last answer, as a quote/) && await until(() => page.$eval('#composer', (c) => /Reply to: Make it shorter/.test(c.innerText)), 5000), await page.$eval('#composer', (c) => c.innerText));
		await page.$eval('#composer', (c) => { c.innerText = ''; });
		// quote button
		await page.evaluate(() => { const p = document.createElement('p'); p.id = 'qt'; p.textContent = 'Select this sentence please'; p.style.cssText = 'position:absolute;top:20px;left:20px'; document.body.append(p); const r = document.createRange(); r.selectNodeContents(p); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
		check('QUOTE: button appears on selection', await until(() => page.$eval(Z('.z-quote'), (b) => !b.classList.contains('z-hidden')), 4000));
		await zclick(page, Z('.z-quote'));
		check('QUOTE: selection lands in the message box', await until(() => page.$eval('#composer', (c) => /> ?Select this sentence please/.test(c.innerText)), 4000), await page.$eval('#composer', (c) => c.innerText));
		await page.$eval('#composer', (c) => { c.innerText = ''; });

		// snippet codes with real typing: {{hello}} becomes the saved text before sending
		await ext.evaluate(() => Zen.store.saveSnippet({ code: 'hello', body: 'Hello from {{date}} snippet' }));
		await sleep(600);
		await page.bringToFront();
		await page.click('#composer');
		await page.keyboard.type('say {{hello}} please');
		check('SNIPPET CODE: typing {{hello}} for real swaps in the saved text', !!(await until(() => page.$eval('#composer', (c) => /^say Hello from [A-Z][a-z]+ \d+, 20\d\d snippet please$/.test(c.innerText.trim())), 5000)), await page.$eval('#composer', (c) => c.innerText));
		await page.$eval('#composer', (c) => { c.innerText = ''; });
		await page.evaluate(() => { document.getElementById('composer').textContent = 'go {{hello}}'; });
		await page.focus('#composer');
		const sentBefore = await page.evaluate(() => window.__done);
		await page.keyboard.press('Enter');
		check('SNIPPET CODE: Enter fills in a leftover code first and does not send', !!(await until(() => page.$eval('#composer', (c) => /Hello from/.test(c.innerText) && !/\{\{hello\}\}/.test(c.innerText)), 5000)) && (await page.evaluate(() => window.__done)) === sentBefore);
		await page.$eval('#composer', (c) => { c.innerText = ''; });

		// library shows it
		await ext.bringToFront(); await ext.reload(); await ext.waitForSelector('.item');
		const titles = await ext.$$eval('.item-title', (n) => n.map((x) => x.textContent));
		check('LIBRARY: the saved chat is listed with its title', titles.includes('My rain haiku'), titles);
		await ext.click('.item');
		check('LIBRARY: opening it shows all 4 messages', await until(async () => (await ext.$$('.msg')).length === 4), (await ext.$$('.msg')).length);
		await page.close();

		// ================= CLAUDE: normal chat must not be saved; banner =================
		await wipe(); reset();
		await setSetting({ autoSave: true });
		page = await open('https://claude.ai/new');
		check('BANNER: warns on a new normal chat', await until(() => page.$eval(Z('.z-shared'), (b) => !b.classList.contains('z-hidden') && /everyone/.test(b.textContent)), 5000));
		check('Save chip is hidden in a normal chat', await page.$eval(chip, (b) => getComputedStyle(b).display === 'none'));
		await zclick(page, Z('.z-shared .z-btn--primary'));
		check('BANNER: button opens a private chat', await until(() => page.url().includes('incognito'), 5000), page.url());
		await page.close();
		page = await open('https://claude.ai/new');
		await send(page, '#composer', 'normal chat message', 1);
		await sleep(2500);
		check('PRIVACY: a normal chat is never saved, even with auto-save on', (await chatKeys()).length === 0, await chatKeys());
		check('no banner once the chat has started', await page.$eval(Z('.z-shared'), (b) => b.classList.contains('z-hidden') || b.getAttribute('data-state') === 'leaving'));
		await page.close();

		// ================= CLAUDE: auto-save in incognito =================
		await wipe(); reset();
		await setSetting({ autoSave: true });
		page = await open('https://claude.ai/new?incognito');
		await send(page, '#composer', 'auto saved please', 1);
		check('AUTO-SAVE: incognito chat is stored without pressing Save', !!(await until(async () => (await chatKeys()).length === 1, 8000)), await chatKeys());
		await page.close();
		await setSetting({ autoSave: false });

		// ================= CHATGPT: temporary chat =================
		await wipe(); reset();
		page = await open('https://chatgpt.com/?temporary-chat=true');
		check('Zen button appears on chatgpt.com', await until(() => page.$(Z('.z-dock .z-fab'))));
		await send(page, '#prompt-textarea', 'Explain mutexes', 1);
		check('Save becomes enabled in a temporary chat (id learned from the stream)', await until(async () => page.$eval(chip, (b) => !b.disabled), 8000));
		await zclick(page, chip);
		await until(() => page.$eval(Z('.z-overlay'), (o) => !o.classList.contains('z-hidden')));
		check('title is suggested from the chat', (await page.$eval(Z('.z-overlay input'), (i) => i.value)).length > 0);
		await zclick(page, Z('.z-overlay .z-btn--primary'));
		const g1 = await until(async () => (await store())[`cc_chat_${GPT_CONV}`], 8000);
		check('SAVE (ChatGPT): chat stored with 2 messages, site and model', g1 && g1.messages.length === 2 && g1.site === 'chatgpt' && g1.messages[1].model === 'gpt-test', g1 && { n: g1.messages.length, site: g1.site });
		check('ChatGPT re-read used the page headers (no 403)', state.gpt.forbid === 0, state.gpt.forbid);
		await send(page, '#prompt-textarea', 'And semaphores?', 2);
		check('SYNC (ChatGPT): next message added automatically', !!(await until(async () => ((await store())[`cc_chat_${GPT_CONV}`] || {}).messages?.length === 4, 10000)), ((await store())[`cc_chat_${GPT_CONV}`] || {}).messages?.length);
		await page.close();

		// ChatGPT normal chat is never saved
		await wipe(); reset();
		await setSetting({ autoSave: true });
		page = await open('https://chatgpt.com/');
		await send(page, '#prompt-textarea', 'normal gpt chat', 1);
		await sleep(2500);
		check('PRIVACY (ChatGPT): a normal chat is never saved, even with auto-save on', (await chatKeys()).length === 0, await chatKeys());
		await page.close();

		// ================= OPEN THE ORIGINAL CHAT, OR ADD THE CONVERSATION TO A NEW ONE =================
		const seedChat = (id, url, site, title) => ext.evaluate(async (a) => {
			const mk = (t, i) => ({ role: i % 2 ? 'assistant' : 'user', text: t, at: Date.now(), files: [] });
			await Zen.store.putChat({ id: a.id, url: a.url, site: a.site, title: a.title, messages: ['Question one about mutexes', 'Answer one about mutexes', 'Question two'].map(mk) });
		}, { id, url, site, title });
		const openLibraryItem = async (title) => {
			await ext.bringToFront(); await ext.goto(`chrome-extension://${extId}/src/pages/library/library.html`); await ext.waitForSelector('.item');
			await ext.evaluate((t) => [...document.querySelectorAll('.item')].find((b) => b.textContent.includes(t)).click(), title); await sleep(400);
		};
		const newTab = async (re) => { const t = await browser.waitForTarget((x) => re.test(x.url()), { timeout: 10000 }); const pg = await t.page(); if (process.env.DEBUG) pg.on('console', (m) => console.log('   [tab]', m.text().slice(0, 300))); await pg.bringToFront(); return pg; };
		await wipe(); reset();
		const GONE = 'deadbeef-0000-4000-8000-000000000000';
		await seedChat(GONE, `https://claude.ai/chat/${GONE}`, 'claude', 'Gone chat');
		await openLibraryItem('Gone chat');
		await ext.click('#open-chat');
		let tab = await newTab(/claude\.ai\/chat\/deadbeef/);
		check('OPEN: a chat the site no longer has -> Zen offers to add the conversation to a new chat', !!(await until(() => tab.$eval(Z('.z-resume'), (b) => /no longer on the site/.test(b.textContent)), 12000)), await tab.$eval(Z('.z-resume'), (b) => b.textContent).catch(() => 'no offer shown'));
		await zclick(tab, Z('.z-resume .z-btn--primary'));
		check('OPEN: the button goes to a new private chat', !!(await until(() => tab.url().includes('/new?incognito'), 8000)), tab.url());
		check('OPEN: the whole saved conversation is in the message box', !!(await until(() => tab.$eval('#composer', (c) => /transcript title="Gone chat"/.test(c.innerText) && /Question one about mutexes/.test(c.innerText) && /Ready\./.test(c.innerText)), 10000)), await tab.$eval('#composer', (c) => c.innerText.slice(0, 80)));
		check('OPEN: nothing was sent for the user', !(await tab.evaluate(() => window.__done)));
		check('OPEN: the hand-off is cleared afterwards', !(await store()).cc_pending);
		await tab.close();

		await wipe(); reset();
		await seedChat(CLAUDE_CONV, `https://claude.ai/chat/${CLAUDE_CONV}`, 'claude', 'Still there');
		await openLibraryItem('Still there');
		await ext.click('#open-chat');
		tab = await newTab(new RegExp(`claude\\.ai/chat/${CLAUDE_CONV}`));
		await sleep(3500);
		check('OPEN: a chat that still exists just opens, with no question asked', !(await tab.$(Z('.z-resume'))));
		check('OPEN: the hand-off is cleared once the chat is confirmed', !!(await until(async () => !(await store()).cc_pending, 6000)));
		await tab.close();

		await wipe(); reset();
		await seedChat(GPT_CONV, `https://chatgpt.com/c/${GPT_CONV}`, 'chatgpt', 'GPT old chat');
		await openLibraryItem('GPT old chat');
		await ext.click('#continue');
		tab = await newTab(/chatgpt\.com\/\?temporary-chat=true/);
		check('CONTINUE (ChatGPT): opens a new temporary chat with the conversation in the message box', !!(await until(() => tab.$eval('#prompt-textarea', (c) => /transcript title="GPT old chat"/.test(c.innerText) && /ChatGPT: Answer one/.test(c.innerText)), 10000)), await tab.$eval('#prompt-textarea', (c) => c.innerText.slice(0, 80)));
		await tab.close();

		const GPT_GONE = 'cccccccc-0000-4000-8000-000000000000';
		await seedChat(GPT_GONE, `https://chatgpt.com/c/${GPT_GONE}`, 'chatgpt', 'GPT gone chat');
		await openLibraryItem('GPT gone chat');
		await ext.click('#open-chat');
		tab = await newTab(/chatgpt\.com\/c\/cccccccc/);
		check('OPEN (ChatGPT): a missing chat gets the same offer', !!(await until(() => tab.$eval(Z('.z-resume'), (b) => /no longer on the site/.test(b.textContent)), 12000)));
		await tab.close();

		// a long chat must not make the whole page scroll (the sidebar used to slide off the top)
		await wipe();
		await ext.evaluate(async () => {
			const msgs = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `Paragraph ${i} lorem ipsum dolor sit amet. `.repeat(30), at: Date.now(), files: [] }));
			await Zen.store.putChat({ id: 'long', site: 'claude', title: 'Very long chat', messages: msgs });
		});
		await ext.setViewport({ width: 1366, height: 650 });
		await ext.goto(`chrome-extension://${extId}/src/pages/library/library.html`); await ext.waitForSelector('.item');
		await ext.click('.item'); await sleep(500);
		const lay = await ext.evaluate(() => { document.getElementById('reader').scrollTo(0, 1e6); window.scrollTo(0, 500); return { docH: document.documentElement.scrollHeight, innerH: innerHeight, y: scrollY, sideTop: document.querySelector('.side').getBoundingClientRect().top }; });
		check('LAYOUT: a long chat never makes the page itself scroll', lay.docH <= lay.innerH + 1 && lay.y === 0 && lay.sideTop >= 0 && lay.sideTop <= 16, lay); // the sidebar floats a few px in, and never scrolls away

		// ================= LIBRARY: every action, on the real extension page =================
		await wipe();
		await ext.bringToFront();
		await ext.goto(`chrome-extension://${extId}/src/pages/library/library.html`);
		await ext.evaluate(async () => {
			const mk = (id, title, texts) => ({ id, site: 'claude', title, messages: texts.map((t, i) => ({ role: i % 2 ? 'assistant' : 'user', text: t, at: Date.now(), files: [] })) });
			await Zen.store.putChat(mk('A', 'Alpha plan', ['Explain a mutex', 'A mutex guards a resource.']));
			await Zen.store.putChat(mk('B', 'Beta notes', ['Plan Lisbon', 'Day one: Alfama.']));
			await Zen.store.putChat(mk('C', 'Gamma draft', ['Write a poem', 'Roses are red.']));
		});
		await ext.reload(); await ext.waitForSelector('.item');
		const items = () => ext.$$eval('.item-title', (n) => n.map((x) => x.textContent));
		check('LIBRARY: three seeded chats are listed', (await items()).length === 3, await items());
		await ext.type('#search', 'mutex'); await sleep(400);
		check('LIBRARY: search finds the chat by message text', (await items()).join() === 'Alpha plan', await items());
		await ext.$eval('#search', (i) => { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(300);
		await ext.evaluate(() => [...document.querySelectorAll('.item')].find((b) => /Alpha/.test(b.textContent)).click()); await sleep(400);
		await ext.click('#star'); await sleep(400);
		check('LIBRARY: star is saved', (await store()).cc_chat_A.starred === true);
		await ext.click('#title'); await ext.waitForSelector('.chat-title-input');
		await ext.$eval('.chat-title-input', (i) => { i.value = 'Renamed Alpha'; }); await ext.focus('.chat-title-input'); await ext.keyboard.press('Enter'); await sleep(500);
		check('LIBRARY: rename is saved', (await store()).cc_chat_A.title === 'Renamed Alpha', (await store()).cc_chat_A.title);
		await ext.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Add tag/.test(b.textContent))?.click()); await ext.waitForSelector('.tag-input');
		await ext.type('.tag-input', 'Work'); await ext.keyboard.press('Enter'); await sleep(500);
		check('LIBRARY: tag is saved (lower-cased)', ((await store()).cc_chat_A.tags || []).join() === 'work', (await store()).cc_chat_A.tags);
		await ext.type('#note', 'remember this'); await ext.$eval('#note', (n) => n.blur()); await sleep(600);
		check('LIBRARY: note is saved', (await store()).cc_chat_A.note === 'remember this', (await store()).cc_chat_A.note);
		check('LIBRARY: nothing else was touched by those edits', (await store()).cc_chat_B.title === 'Beta notes' && (await store()).cc_chats_index.length === 3);

		await ext.click('#more-btn'); await ext.evaluate(() => document.querySelector('[data-fmt="delete"]').click()); await sleep(600);
		check('LIBRARY: delete removes the chat', !(await store()).cc_chat_A && (await store()).cc_chats_index.length === 2);
		await ext.evaluate(() => document.getElementById('toast-undo').click()); await sleep(800);
		const back = (await store()).cc_chat_A;
		check('LIBRARY: undo restores it with its star, title and tag', back && back.title === 'Renamed Alpha' && back.starred === true && (back.tags || []).join() === 'work', back && { t: back.title, s: back.starred });

		// exports and backup (capture the downloaded file contents)
		await ext.evaluate(() => { window.__files = []; const orig = URL.createObjectURL; URL.createObjectURL = (b) => { window.__files.push(b); return orig(b); }; });
		const grab = async (fmt) => { await ext.evaluate(() => { window.__files = []; }); await ext.evaluate(() => document.getElementById('more-btn').click()); await ext.evaluate((f) => document.querySelector(`[data-fmt="${f}"]`).click(), fmt); await sleep(500); return ext.evaluate(async () => (window.__files[0] ? window.__files[0].text() : '')); };
		await ext.evaluate(() => [...document.querySelectorAll('.item')].find((b) => /Renamed/.test(b.textContent)).click()); await sleep(400);
		const md = await grab('md'); check('EXPORT: Markdown has the title and both messages', /# Renamed Alpha/.test(md) && /Explain a mutex/.test(md) && /A mutex guards/.test(md));
		const fm = await grab('md-fm'); check('EXPORT: Markdown with front matter', /^---\ntitle: "Renamed Alpha"\nsource: claude/.test(fm) && /tags: \["work"\]/.test(fm), fm.slice(0, 120));
		const html = await grab('html'); check('EXPORT: self-contained HTML page', /^<!doctype html>/.test(html) && !/<script/i.test(html) && /Renamed Alpha/.test(html));
		const json = await grab('json'); check('EXPORT: JSON round-trips', JSON.parse(json).title === 'Renamed Alpha');
		const code = await grab('copy'); // copy goes to the clipboard, not a file: just make sure nothing crashed
		await ext.evaluate(() => { if (document.getElementById('settings').classList.contains('hidden')) document.getElementById('settings-btn').click(); }); await sleep(400);
		await ext.evaluate(() => { window.__files = []; }); await ext.click('#backup'); await sleep(600);
		const backup = await ext.evaluate(async () => (window.__files[0] ? window.__files[0].text() : ''));
		const parsed = JSON.parse(backup || '{}');
		check('BACKUP: file holds every chat with notes and tags', parsed.app === 'zen' && parsed.chats.length === 3 && parsed.chats.find((c) => c.id === 'A').note === 'remember this');
		check('BACKUP: remembered when it was made', ((await store()).cc_settings || {}).lastBackupAt > 0);
		const bak = path.join(certDir, 'backup.json'); fs.writeFileSync(bak, backup);
		await wipe(); await ext.reload(); await sleep(500);
		await ext.evaluate(() => { if (document.getElementById('settings').classList.contains('hidden')) document.getElementById('settings-btn').click(); }); await sleep(300);
		const up = await ext.$('#restore-file'); await up.uploadFile(bak); await sleep(1200);
		const restored = await store();
		check('RESTORE: all chats come back with notes, tags and stars', (restored.cc_chats_index || []).length === 3 && restored.cc_chat_A.note === 'remember this' && restored.cc_chat_A.starred === true);

		// passcode lock with the real PBKDF2
		await ext.reload(); await sleep(500);
		await ext.evaluate(() => { if (document.getElementById('settings').classList.contains('hidden')) document.getElementById('settings-btn').click(); }); await sleep(300);
		await ext.type('#passcode-new', 'open-sesame'); await ext.click('#passcode-set'); await sleep(2000);
		check('LOCK: passcode is set and only its hash is stored', /^On/.test(await ext.$eval('#lock-state', (n) => n.textContent)) && !JSON.stringify(await store()).includes('open-sesame'));
		await ext.click('#lock-now'); await sleep(800);
		check('LOCK: lock screen hides the library', await ext.$eval('#lock', (n) => !n.classList.contains('hidden')) && await ext.$eval('#app', (n) => getComputedStyle(n).display === 'none'));
		await ext.type('#lock-input', 'wrong'); await ext.keyboard.press('Enter'); await sleep(1500);
		check('LOCK: a wrong passcode is refused', /not right/.test(await ext.$eval('#lock-error', (n) => n.textContent)));
		await ext.$eval('#lock-input', (i) => { i.value = ''; }); await ext.type('#lock-input', 'open-sesame'); await ext.keyboard.press('Enter'); await sleep(2000);
		check('LOCK: the right passcode opens it', await ext.$eval('#lock', (n) => n.classList.contains('hidden')) && (await ext.$$('.item')).length === 3);
		const pop = await browser.newPage(); await pop.bringToFront();
		await pop.goto(`chrome-extension://${extId}/src/pages/popup/popup.html`); await sleep(1200);
		check('LOCK: the toolbar popup hides chats while locked', /Locked/.test(await pop.$eval('#pp-empty', (n) => n.textContent)) && (await pop.$$('.pp-item')).length === 0);
		await pop.close();
		await ext.bringToFront();
		await ext.type('#passcode-current', 'open-sesame'); await ext.click('#passcode-remove'); await sleep(2000);
		check('LOCK: passcode can be removed with the current one', /^Off/.test(await ext.$eval('#lock-state', (n) => n.textContent)));
		const pop2 = await browser.newPage(); await pop2.bringToFront();
		await pop2.goto(`chrome-extension://${extId}/src/pages/popup/popup.html`); await sleep(1000);
		check('POPUP: lists saved chats when not locked', (await pop2.$$('.pp-item')).length >= 1);
		await pop2.close();

		// a setting survives a reload
		await ext.bringToFront();
		await ext.evaluate(() => { if (document.getElementById('settings').classList.contains('hidden')) document.getElementById('settings-btn').click(); }); await sleep(300);
		await ext.evaluate(() => document.querySelector('input[data-setting="sharedWarning"]').click()); await sleep(500);
		await ext.reload(); await sleep(600);
		check('SETTINGS: a switch is remembered after reload', ((await store()).cc_settings || {}).sharedWarning === false);

		check('no page errors from Zen', errors.length === 0, errors.slice(0, 3));
	} catch (e) {
		check('e2e run completed without crashing', false, e.stack);
	} finally {
		await browser.close();
		server.close();
	}
	const bad = results.filter((r) => !r[1]).length;
	console.log(`\n${results.length - bad}/${results.length} end-to-end checks passed`);
	process.exit(bad ? 1 : 0);
})();
