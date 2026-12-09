// Builds a page that runs the real library UI against an in-memory chrome.storage and drives it.
// Usage: node tests/library-harness.js <siteDir> [light|dark]   (siteDir/root -> project symlink)
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const [out, mode = 'light'] = process.argv.slice(2);

let html = fs.readFileSync(path.join(ROOT, 'src/pages/library/library.html'), 'utf8');
html = html.replace(/(src|href)="(?!http|\/)([^"]+)"/g, (m, a, p) => `${a}="/root/${path.posix.normalize(path.posix.join('src/pages/library', p))}"`);

const stub = `<script>
const mem = { cc_settings: { autoSave: false } };
const now = Date.now();
const seed = (id, title, msgs, extra = {}) => { mem['cc_chat_' + id] = { id, title, savedAt: now - 7200e3, updatedAt: now - (extra.ago || 60e3), starred: !!extra.starred, tags: extra.tags || [], messages: msgs }; };
const U = (t) => ({ role: 'user', text: t, at: now - 1e5, files: [] });
const A = (t) => ({ role: 'assistant', text: t, at: now - 9e4, files: [] });
seed('c1', 'Mutex vs semaphore', [U('Explain the difference between a mutex and a semaphore'), A('A **mutex** guards one resource.\\n\\n\`\`\`python\\nlock.acquire()\\n\`\`\`\\n\\nA semaphore counts permits.'), U('Give me a Python example'), A('Here is one with threading.Semaphore.')], { starred: true });
seed('c2', 'Trip planning: Lisbon', [U('Plan 3 days in Lisbon'), A('Day 1: Alfama and the castle.')], { ago: 5 * 3600e3 });
seed('c3', 'Contract clause review', [U('Is this indemnity clause standard?'), A('Mostly, but note two points.')], { ago: 3 * 86400e3 });
mem.cc_chats_index = Object.values(mem).filter((v) => v && v.messages).map((c) => ({ id: c.id, title: c.title, savedAt: c.savedAt, updatedAt: c.updatedAt, count: c.messages.length, preview: c.messages[0].text, starred: c.starred, tags: c.tags }));
const listeners = [];
const fire = (o) => listeners.forEach((f) => f(Object.fromEntries(Object.keys(o).map((k) => [k, {}])), 'local'));
window.__clip = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__clip = t; } } });
window.confirm = () => true;
window.chrome = { storage: { local: {
  get(k, cb) { cb(k === null ? JSON.parse(JSON.stringify(mem)) : Object.fromEntries([].concat(k).filter((x) => x in mem).map((x) => [x, JSON.parse(JSON.stringify(mem[x]))]))); },
  set(o, cb) { Object.assign(mem, JSON.parse(JSON.stringify(o))); cb && cb(); fire(o); },
  remove(k, cb) { [].concat(k).forEach((x) => delete mem[x]); cb && cb(); fire(Object.fromEntries([].concat(k).map((x) => [x, 1]))); },
  getBytesInUse(k, cb) { cb(JSON.stringify(mem).length); } },
  onChanged: { addListener(f) { listeners.push(f); } } }, runtime: {} };
</script>`;

const test = `<script>
window.addEventListener('load', async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const CC = Zen, res = { checks: {}, notes: [] };
  const ok = (n, c, note) => { res.checks[n] = !!c; if (!c) res.notes.push(n + (note !== undefined ? ': ' + note : '')); };
  const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  const shotView = (location.search.match(/shot=([a-z]+)/) || [])[1];
  if (shotView) { // screenshot mode: show one view and stop, no tests
    await wait(900);
    if (shotView === 'settings') $('#settings-btn').click();
    if (shotView === 'guide') $('#guide-btn').click();
    if (shotView === 'snippets') { await CC.store.saveSnippet({ title: 'Explain it simply', body: 'Explain {{topic}} like I am new to it. Keep it under 150 words.' }); await wait(300); $('#tab-snippets').click(); await wait(300); $$('.item')[1].click(); }
    if (shotView === 'menu') { $('#more-btn').click(); }
    if (shotView === 'dropdown') { $('#sort').previousElementSibling.querySelector('.dd-btn').click(); }
    if (shotView === 'collapsed') { $('#side-toggle').click(); }
    await wait(500);
    const pre = document.createElement('pre'); pre.id = 'result'; pre.textContent = JSON.stringify({ checks: {}, notes: [] }); document.body.appendChild(pre);
    return;
  }
  try {
    await wait(900);
    ok('lists all saved chats', $$('.item').length === 3, $$('.item').length);
    ok('newest chat opens first', $('#title').textContent === 'Mutex vs semaphore', $('#title').textContent);
    ok('shows 4 messages with You / Claude labels', $$('.msg').length === 4 && $$('.msg-name').map((b) => b.textContent).join() === 'You,Claude,You,Claude');
    ok('Claude text uses the serif reading font', /Tiempos|Georgia|Palatino|serif/i.test(getComputedStyle($('.msg--assistant .msg-body')).fontFamily), getComputedStyle($('.msg--assistant .msg-body')).fontFamily);
    ok('your text uses the sans font in a bubble', !/Georgia|Palatino/i.test(getComputedStyle($('.msg--user .msg-body')).fontFamily) && parseFloat(getComputedStyle($('.msg--user .msg-body')).borderRadius) >= 12);
    ok('code block rendered with copy button', !!$('.md-code .md-copy'));
    ok('one calm summary line under the title', /^4 messages · saved /.test($('#meta').textContent), $('#meta').textContent);
    ok('chat list is grouped by date', $$('.group').map((g) => g.textContent).join() === 'Today,This week,Earlier' || $$('.group').length >= 2, $$('.group').map((g) => g.textContent).join());
    ok('header shows star, Open chat, Continue and more', $$('.actions > *').length === 4, $$('.actions > *').length);
    ok('starred chat shows the star', $('#star').getAttribute('aria-pressed') === 'true');

    // the Guide: everything Zen can do, and where
    $('#guide-btn').click(); await wait(300);
    ok('the Guide button opens the feature guide', !$('#welcome').classList.contains('hidden') && $$('.guide-item').length >= 15, $$('.guide-item').length);
    ok('every guide entry says where to find it', $$('.guide-item').every((n) => n.querySelector('.guide-where').textContent.length >= 4));
    ok('site-specific features are labelled', $$('.guide-site').map((n) => n.textContent).sort().join() === 'ChatGPT,Claude');
    ok('Guide mentions Quote, Insert, Panic hide and the passcode', ['Quote selected text', 'Insert the last answer', 'Panic hide', 'Passcode lock'].every((t) => $('#guide').textContent.includes(t)));
    $$('.item').find((n) => /Mutex/.test(n.textContent)).click(); await wait(300);

    const change = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    // Open chat / Continue in new chat hand-off to the site
    window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; // the harness has no tabs API; the library falls back to window.open
    await CC.store.patchChat('c1', { url: 'https://claude.ai/chat/c1' });
    $('#open-chat').click(); await wait(400);
    let pend = await CC.store.getPending();
    ok('Open chat asks the site page to check the original chat', pend && pend.mode === 'open' && pend.chatId === 'c1', JSON.stringify(pend));
    $('#continue').click(); await wait(400);
    pend = await CC.store.getPending();
    ok('Continue in new chat asks the next page to insert the conversation', pend && pend.mode === 'insert' && pend.chatId === 'c1', JSON.stringify(pend));
    await CC.store.clearPending();
    ok('a chat without a saved address still opens a new chat with the context', (await (async () => { await CC.store.patchChat('c2', { url: null }); $$('.item').find((n) => /Trip/.test(n.textContent)).click(); await wait(300); $('#open-chat').click(); await wait(400); return CC.store.getPending(); })())?.mode === 'insert');
    await CC.store.clearPending();
    $$('.item').find((n) => /Mutex/.test(n.textContent)).click(); await wait(300);

    $('#guide-btn').click(); await wait(300);
    $('#start-claude').click(); $('#start-chatgpt').click(); await wait(200);
    ok('welcome page can start a private chat on either site', window.__opened.includes('https://claude.ai/new?incognito') && window.__opened.includes('https://chatgpt.com/?temporary-chat=true'), JSON.stringify(window.__opened));
    $$('.item').find((n) => /Mutex/.test(n.textContent)).click(); await wait(300);
    ok('chat header shows a reading time', /min read/.test($('#meta').textContent), $('#meta').textContent);
    ok('dropdowns use the flat custom style (no browser arrow)', ['#sort', '#filter', '#retention'].every((q) => { const cs = getComputedStyle($(q)); return cs.appearance === 'none' && /svg/.test(cs.backgroundImage); }));

    // custom dropdowns: a glass button + listbox stand in front of each native select, which stays the source of truth
    const dd = (q) => $(q).previousElementSibling;
    ok('every select gets a custom dropdown and the native one is hidden', $$('select.select').length >= 7 && $$('select.select').every((s) => s.previousElementSibling?.classList.contains('dd') && getComputedStyle(s).display === 'none'));
    const sortBtn = dd('#sort').querySelector('.dd-btn');
    ok('the dropdown button shows the current choice', sortBtn.textContent.trim() === 'Newest first' && sortBtn.getAttribute('aria-label') === 'Sort chats', sortBtn.textContent);
    sortBtn.click(); await wait(300);
    const pop = document.getElementById(sortBtn.getAttribute('aria-controls'));
    ok('clicking opens a listbox with every option and a check on the current one', sortBtn.getAttribute('aria-expanded') === 'true' && !pop.hidden && pop.getAttribute('role') === 'listbox' && pop.querySelectorAll('[role="option"]').length === 4 && pop.querySelector('[aria-selected="true"]').textContent === 'Newest first' && pop.dataset.state === 'open' && pop.dataset.side === 'bottom' && /^top left$|^0px 0px/.test(pop.style.getPropertyValue('--dd-origin') + (pop.style.getPropertyValue('--dd-origin') ? '' : getComputedStyle(pop).transformOrigin)), [sortBtn.getAttribute('aria-expanded'), pop.hidden, pop.querySelectorAll('[role="option"]').length, pop.querySelector('[aria-selected="true"]')?.textContent, getComputedStyle(pop).opacity, pop.dataset.state].join('|'));
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(300);
    ok('a click outside closes it', sortBtn.getAttribute('aria-expanded') === 'false' && pop.hidden);
    sortBtn.focus(); key(sortBtn, 'ArrowDown');
    ok('ArrowDown opens it from the keyboard instantly, focus in the list', !pop.hidden && pop.hasAttribute('data-instant') && document.activeElement === pop);
    key(pop, 'ArrowDown'); key(pop, 'ArrowDown'); key(pop, 'Enter'); await wait(250);
    ok('arrows + Enter choose: the native select, the button and the list all update', $('#sort').value === 'title' && sortBtn.textContent.trim() === 'Title A to Z' && $$('.item-title')[0].textContent === 'Contract clause review' && pop.hidden && document.activeElement === sortBtn, $('#sort').value);
    key(sortBtn, 'Enter'); key(pop, 'Home'); const home = pop.querySelector('[data-active]')?.textContent; key(pop, 'End');
    ok('Home and End jump to the ends of the list', home === 'Newest first' && pop.querySelector('[data-active]')?.textContent === 'Longest first');
    key(pop, 'o');
    ok('type-ahead jumps to a matching option', pop.querySelector('[data-active]')?.textContent === 'Oldest first');
    key(pop, 'Escape'); await wait(50);
    ok('Escape closes without changing the choice and returns focus', pop.hidden && $('#sort').value === 'title' && document.activeElement === sortBtn);
    change($('#sort'), 'recent'); await wait(150);
    ok('setting the native select from code updates the button', sortBtn.textContent.trim() === 'Newest first');
    $('#retention').value = '90';
    ok('even without a change event', dd('#retention').textContent.trim() === 'After 90 days');
    $('#retention').value = '0';

    // sidebar: collapse to a rail, remember it, expand again; a drawer on narrow windows
    const readerW = () => $('#reader').getBoundingClientRect().width;
    const w0 = readerW();
    $('#side-toggle').click(); await wait(400);
    ok('the sidebar button collapses the sidebar to a rail', $('#app').classList.contains('is-collapsed') && getComputedStyle($('#side')).visibility === 'hidden' && getComputedStyle($('#rail')).visibility === 'visible' && $('#rail-expand').getAttribute('aria-expanded') === 'false');
    ok('the reader is wider while the sidebar is collapsed', readerW() > w0 + 200, w0 + ' -> ' + readerW());
    ok('the collapsed state is remembered', JSON.parse(localStorage.getItem('zen_prefs')).sidebar === 'collapsed');
    const frame = async (w) => { const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;left:0;top:0;width:' + w + 'px;height:700px;border:0;visibility:hidden'; f.src = location.pathname + '?shot=frame'; document.body.append(f); await new Promise((r) => { f.onload = r; }); await wait(1500); return f; };
    let fr = await frame(1280); // the same page loaded again (screenshot mode, so it runs no tests of its own)
    ok('the collapsed sidebar survives a reload', fr.contentDocument.getElementById('app').classList.contains('is-collapsed'));
    fr.remove();
    $('#rail-expand').click(); await wait(400);
    ok('the rail button expands it and the reader gets its width back', !$('#app').classList.contains('is-collapsed') && getComputedStyle($('#side')).visibility === 'visible' && Math.abs(readerW() - w0) < 2, readerW());
    key(document, '[');
    ok('[ hides the sidebar at once (keyboard: no animation)', $('#app').classList.contains('is-collapsed') && $('#app').classList.contains('no-anim'));
    await wait(100); key(document, '['); await wait(100);
    ok('[ again shows it', !$('#app').classList.contains('is-collapsed') && JSON.parse(localStorage.getItem('zen_prefs')).sidebar === 'open');
    fr = await frame(700);
    const fd = fr.contentDocument, fw = fr.contentWindow, fapp = fd.getElementById('app'), fcs = (id) => fw.getComputedStyle(fd.getElementById(id));
    ok('narrow window: the sidebar is a drawer over a dim backdrop, open on the list at start', fapp.classList.contains('is-drawer') && fcs('side').position === 'fixed' && fcs('scrim').visibility === 'visible' && fcs('rail').visibility === 'visible');
    fd.querySelectorAll('.item')[0].click();
    for (let i = 0; i < 50 && !(fcs('side').visibility === 'hidden' && !fd.getElementById('chat').classList.contains('hidden')); i++) await wait(100);
    ok('narrow: picking a chat closes the drawer and shows the chat', !fapp.classList.contains('is-drawer') && !fd.getElementById('chat').classList.contains('hidden') && fcs('side').visibility === 'hidden', [fapp.className, fd.getElementById('chat').className, fcs('side').visibility, fd.querySelectorAll('.item').length].join('|'));
    fd.getElementById('rail-expand').click(); await wait(400);
    ok('narrow: the rail button opens the drawer', fapp.classList.contains('is-drawer') && fcs('side').visibility === 'visible');
    fd.dispatchEvent(new fw.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(100);
    ok('narrow: Escape closes it', !fapp.classList.contains('is-drawer'));
    fd.getElementById('rail-expand').click(); await wait(400); fd.getElementById('scrim').click(); await wait(400);
    ok('narrow: a click on the backdrop closes it', !fapp.classList.contains('is-drawer'));
    fr.remove();
    type($('#search'), 'mutex'); await wait(400);
    key($('#search'), 'Escape'); await wait(400);
    ok('Escape clears the search box', $('#search').value === '' && $$('.item').length === 3);
    await CC.store.patchChat('c1', { url: 'https://claude.ai/chat/c1' });
    $('#more-btn').click(); $('#more-pop [data-fmt="link"]').click(); await wait(300);
    ok('the original link can be copied', window.__clip === 'https://claude.ai/chat/c1', window.__clip);

    // accounts
    await CC.store.patchChat('c1', { orgId: 'org-aaaaaa111' }); await CC.store.patchChat('c2', { orgId: 'org-bbbbbb222' }); await wait(500);
    ok('with two accounts the Filter menu lists them', [...$('#filter').options].filter((o) => o.value.startsWith('acct:')).length === 2);
    change($('#filter'), 'acct:org-bbbbbb222'); await wait(300);
    ok('filtering by account shows only that account', $$('.item').length === 1 && /Trip/.test($$('.item')[0].textContent));
    ok('the Filter dropdown follows options added from code', $('#filter').previousElementSibling.textContent.trim() === 'Account org-bb', $('#filter').previousElementSibling.textContent);
    change($('#filter'), 'all'); await wait(200);
    await CC.store.setSettings({ accountNames: { 'org-aaaaaa111': 'Work' } }); await wait(500);
    ok('account names show in the chat list', $$('.item-site').some((n) => n.textContent === 'Work'));
    await CC.store.patchChat('c1', { orgId: null }); await CC.store.patchChat('c2', { orgId: null }); await wait(300);

    // sort, filter and the richer search syntax
    change($('#sort'), 'title'); await wait(200);
    ok('sort by title orders the list', $$('.item-title').map((n) => n.textContent).join('|') === 'Contract clause review|Mutex vs semaphore|Trip planning: Lisbon', $$('.item-title').map((n) => n.textContent).join('|'));
    ok('date group headings only show for newest-first', $$('.group').length === 0);
    change($('#sort'), 'longest'); await wait(200);
    ok('sort by longest puts the 4-message chat first', $$('.item-title')[0].textContent === 'Mutex vs semaphore');
    change($('#sort'), 'recent');
    change($('#filter'), 'chatgpt'); await wait(200);
    ok('filter by site hides chats from the other site', $$('.item').length === 0);
    change($('#filter'), 'claude'); await wait(200);
    ok('Claude filter keeps older chats that have no site recorded', $$('.item').length === 3);
    change($('#filter'), 'all'); await wait(200);
    type($('#search'), '"mutex vs"'); await wait(250);
    ok('quoted phrase matches exactly', $$('.item').length === 1);
    type($('#search'), 'semaphore -python'); await wait(250);
    ok('-word excludes chats containing it', $$('.item').length === 0);
    type($('#search'), 'lisbon alfama'); await wait(250);
    ok('every word must match (any message)', $$('.item').length === 1 && /Lisbon/.test($$('.item')[0].textContent));
    type($('#search'), ''); await wait(250);

    // long messages collapse; more export formats
    const c3before = JSON.parse(JSON.stringify(await CC.store.getChat('c3')));
    await CC.store.patchChat('c3', { site: 'chatgpt', model: 'gpt-5', messages: [...c3before.messages, { role: 'assistant', text: 'Long paragraph. '.repeat(250), at: Date.now(), files: [] }] });
    await wait(400);
    $$('.item').find((n) => /Contract/.test(n.textContent)).click(); await wait(300);
    ok('very long messages start collapsed with a Show more button', $$('.msg-body.is-clamped').length === 1 && $$('.msg-more').length === 1);
    $('.msg-more').click();
    ok('Show more expands it', $$('.msg-body.is-clamped').length === 0 && /less/.test($('.msg-more').textContent));
    const origCreate = URL.createObjectURL; window.__blobs = [];
    URL.createObjectURL = (b) => { window.__blobs.push(b); return origCreate(b); };
    const grab = async (fmt) => { window.__blobs = []; $('#more-btn').click(); $('#more-pop [data-fmt="' + fmt + '"]').click(); await wait(300); return window.__blobs[0] ? await window.__blobs[0].text() : ''; };
    const fm = await grab('md-fm');
    ok('Markdown export can carry YAML front matter', /^---\\ntitle: "Contract clause review"\\nsource: chatgpt\\nmodel: "gpt-5"/.test(fm) && /\\ntags: \\[\\]\\n---\\n\\n# Contract/.test(fm), fm.slice(0, 160));
    const html = await grab('html');
    ok('HTML export is one self-contained page with no scripts', /^<!doctype html>/.test(html) && !/<script/i.test(html) && /<title>Contract clause review<\\/title>/.test(html) && /ChatGPT/.test(html));
    ok('HTML export escapes user text', !/<img|onerror/i.test(html));
    await CC.store.patchChat('c3', { site: c3before.site, model: c3before.model, messages: c3before.messages });
    await wait(300);

    // help overlay, panic hide, shortcuts switch
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true })); await wait(100);
    ok('? opens the shortcuts help', !$('#help').classList.contains('hidden'));
    key(document, 'Escape'); await wait(100);
    ok('Escape closes the help', $('#help').classList.contains('hidden'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'H', ctrlKey: true, shiftKey: true, bubbles: true })); await wait(100);
    ok('Ctrl+Shift+H blurs everything (panic hide)', document.documentElement.classList.contains('cc-panic') && getComputedStyle(document.body).filter.includes('blur'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'H', ctrlKey: true, shiftKey: true, bubbles: true })); await wait(100);
    ok('and again shows it', !document.documentElement.classList.contains('cc-panic'));
    await CC.store.setSettings({ shortcuts: false }); await wait(300);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true })); await wait(100);
    ok('single-key shortcuts can be switched off', $('#help').classList.contains('hidden'));
    await CC.store.setSettings({ shortcuts: true }); await wait(300);

    // passcode lock
    // Headless "virtual time" runs ahead of real off-thread crypto, so the page-level UI test swaps in a deterministic stand-in.
    // The real PBKDF2 path is covered by tests/lock.test.js.
    crypto.subtle.importKey = async (_fmt, raw) => raw;
    crypto.subtle.deriveBits = async (algo, raw) => {
      const bytes = new Uint8Array(32); let h = 2166136261;
      for (const b of [...new Uint8Array(raw), ...new Uint8Array(algo.salt)]) h = Math.imul(h ^ b, 16777619);
      for (let i = 0; i < 32; i++) { h = Math.imul(h ^ (i + 1), 16777619); bytes[i] = h >>> 24; }
      return bytes.buffer;
    };
    $('#settings-btn').click(); await wait(300);
    ok('lock starts off', /^Off/.test($('#lock-state').textContent) && $('#passcode-remove').disabled);
    type($('#passcode-new'), 'abc'); $('#passcode-set').click(); await wait(300);
    ok('a short passcode is refused', /^Off/.test($('#lock-state').textContent));
    type($('#passcode-new'), 'pass1234'); $('#passcode-set').click(); await wait(600);
    ok('passcode can be set', /^On/.test($('#lock-state').textContent));
    $('#lock-now').click(); await wait(500);
    ok('Lock now shows the lock screen and hides the library', document.body.classList.contains('is-locked') && !$('#lock').classList.contains('hidden') && getComputedStyle($('#app')).display === 'none');
    type($('#lock-input'), 'wrong'); $('#lock-form').dispatchEvent(new Event('submit', { cancelable: true })); await wait(600);
    ok('a wrong passcode is rejected', /not right/.test($('#lock-error').textContent) && document.body.classList.contains('is-locked'));
    type($('#lock-input'), 'pass1234'); $('#lock-form').dispatchEvent(new Event('submit', { cancelable: true })); await wait(800);
    ok('the right passcode unlocks it', !document.body.classList.contains('is-locked') && $('#lock').classList.contains('hidden'));
    ok('the passcode itself is never stored', !JSON.stringify(mem).includes('pass1234') && /^[0-9a-f]{64}$/.test(mem.cc_lock.hash));
    type($('#passcode-current'), 'pass1234'); $('#passcode-remove').click(); await wait(600);
    ok('passcode can be removed with the current one', /^Off/.test($('#lock-state').textContent));
    $('#settings-back').click(); await wait(200);

    $$('.item').find((n) => /Mutex/.test(n.textContent)).click(); await wait(300);

    // search + highlight
    type($('#search'), 'semaphore'); await wait(300);
    ok('search filters the list', $$('.item').length === 1, $$('.item').length);
    ok('matches are highlighted in the open chat', $$('mark').length >= 2, $$('mark').length);
    key($('#search'), 'Enter'); await wait(200);
    ok('Enter jumps to the next match', $$('mark.is-current').length === 1);
    type($('#search'), 'zzzz-nothing'); await wait(300);
    ok('empty search result says so', $$('.item').length === 0 && /match/i.test($('#list-empty').textContent), $('#list-empty').textContent);
    type($('#search'), ''); await wait(300);
    ok('clearing search restores the list and removes highlights', $$('.item').length === 3 && $$('mark').length === 0);

    // tags
    const tagInput = $('.tag-input'); tagInput.value = 'Work'; key(tagInput, 'Enter'); await wait(400);
    ok('tag is added and normalised', ((await CC.store.getChat('c1')).tags || []).join() === 'work', JSON.stringify((await CC.store.getChat('c1')).tags));
    ok('tag filter chip appears', $$('.chip').map((c) => c.textContent).join() === '#work');
    $('.chip').click(); await wait(200);
    ok('clicking a tag filters the list', $$('.item').length === 1);
    $('.chip').click(); await wait(200);
    ok('clicking again clears the filter', $$('.item').length === 3);

    // outline + reading options
    ok('jump-to lists your prompts', $$('#jump-list .outline-item').length === 2, $$('#jump-list .outline-item').length);
    $('#font-up').click(); await wait(100);
    ok('text size can be increased', getComputedStyle(document.documentElement).getPropertyValue('--read-size').trim() === '18px');
    $('#wide').click(); await wait(100);
    ok('wide layout widens the reading column', getComputedStyle(document.documentElement).getPropertyValue('--read-width').trim() === '980px');
    $('#more-btn').click(); await wait(100);
    ok('More menu opens with everything inside', !$('#more-pop').classList.contains('hidden') && $$("#more-pop button[data-fmt]").length === 12, $$("#more-pop button[data-fmt]").length);
    $('#more-pop [data-fmt="code"]').click(); await wait(200);
    ok('Copy all code copies only the code blocks', window.__clip === 'lock.acquire()', JSON.stringify(window.__clip));
    $('#more-btn').click(); $('#more-pop [data-fmt="copy"]').click(); await wait(200);
    ok('Copy whole chat includes both sides', /## You/.test(window.__clip) && /## Claude/.test(window.__clip));
    $('#more-btn').click(); $('#more-pop [data-fmt="continue-copy"]').click(); await wait(200);
    ok('Continue prompt wraps the transcript for a new chat', /<transcript title="Mutex vs semaphore">/.test(window.__clip) && /Ready\./.test(window.__clip));
    $$('.msg-fork')[1].click(); await wait(200);
    ok('fork copies the transcript up to that message only', /A \\*\\*mutex\\*\\* guards/.test(window.__clip) && !/Give me a Python example/.test(window.__clip), window.__clip);
    ok('Claude chats label the assistant as Claude', /\\nClaude: A/.test(window.__clip), JSON.stringify(window.__clip));
    const before = await CC.store.getChat('c1');
    await CC.store.patchChat('c1', { site: 'chatgpt', messages: before.messages.map((m, i) => (i === 1 ? { ...m, model: 'gpt-5' } : m)) });
    await wait(400);
    ok('ChatGPT chats show the model on the answering message', $$('.msg-model').map((n) => n.textContent).join() === 'gpt-5', $$('.msg-model').length);
    ok('ChatGPT chats label the assistant as ChatGPT and tag the list row', $$('.msg-name').some((n) => n.textContent === 'ChatGPT') && $$('.item-site').length === 1);
    $('#more-btn').click(); $('#more-pop [data-fmt="continue-copy"]').click(); await wait(200);
    ok('Continue prompt uses ChatGPT as the speaker', /\\nChatGPT: A/.test(window.__clip));
    await CC.store.patchChat('c1', { site: 'claude', messages: before.messages });
    await wait(400);
    document.dispatchEvent(new Event('click'));

    // note
    const noteEl = $('#note'); noteEl.value = 'for the exam'; noteEl.dispatchEvent(new Event('change', { bubbles: true })); await wait(400);
    ok('note is saved and searchable', (await CC.store.getChat('c1')).note === 'for the exam');
    type($('#search'), 'exam'); await wait(300);
    ok('search also finds notes', $$('.item').length === 1);
    type($('#search'), ''); await wait(300);

    // live growth: new messages appear in the open thread without reloading
    const c1 = await CC.store.getChat('c1');
    await CC.store.putChat({ ...c1, messages: [...c1.messages, { role: 'user', text: 'And a Go example?', at: 1, files: [] }, { role: 'assistant', text: 'Sure: use a buffered channel.', at: 2, files: [] }] }, { keepTitle: true });
    await wait(600);
    ok('new messages appear in the same thread live', $$('.msg').length === 6, $$('.msg').length);
    ok('thread keeps its tag and star after growing', (await CC.store.getChat('c1')).tags.includes('work') && (await CC.store.getChat('c1')).starred);
    ok('still 3 chats, no duplicate', $$('.item').length === 3);

    // rename
    $('#title').click(); const ti = $('.chat-title-input'); ti.value = 'Renamed thread'; key(ti, 'Enter'); await wait(500);
    ok('rename persists', (await CC.store.getChat('c1')).title === 'Renamed thread');

    // delete + undo
    $('#more-btn').click(); $('#more-pop [data-fmt="delete"]').click(); await wait(500);
    ok('delete removes the chat', $$('.item').length === 2 && !(await CC.store.getChat('c1')));
    ok('undo toast is offered', $('#toast').classList.contains('show') && !$('#toast-undo').classList.contains('hidden'));
    $('#toast-undo').click(); await wait(700);
    const back = await CC.store.getChat('c1');
    ok('undo restores chat with tags, star, note and all messages', back && back.messages.length === 6 && back.tags.includes('work') && back.starred && back.note === 'for the exam' && back.title === 'Renamed thread', JSON.stringify(back && [back.messages.length, back.tags, back.starred]));

    // snippets
    $('#tab-snippets').click(); await wait(300);
    ok('snippets tab shows the editor', !$('#snip').classList.contains('hidden') && $('#chat').classList.contains('hidden'));
    $$('.item')[0].click(); await wait(100);
    type($('#snip-code'), 'Explain Simply'); type($('#snip-body'), 'Explain this like I am new. Today is {{date}}.');
    ok('the code field shows how to use it', /\\{\\{explain-simply\\}\\}/.test($('#snip-code-example').textContent), $('#snip-code-example').textContent);
    $('#snip-save').click(); await wait(500);
    ok('snippet saved', (await CC.store.getSnippets()).length === 1 && (await CC.store.getSnippets())[0].code === 'explain-simply');
    ok('snippet appears in the list', $$('.item').some((i) => i.textContent.includes('{{explain-simply}}')));
    $('#snip-new, .item-new') && $$('.item-new')[0].click(); await wait(200);
    type($('#snip-code'), 'explain-simply'); type($('#snip-body'), 'duplicate'); $('#snip-save').click(); await wait(400);
    ok('a code that is already used is refused', (await CC.store.getSnippets()).length === 1 && /already used/.test($('#toast-text').textContent), $('#toast-text').textContent);
    $$('.item').find((i) => i.textContent.includes('{{explain-simply}}')).click(); await wait(200);
    $('#snip-delete').click(); await wait(400);
    ok('snippet delete offers undo', (await CC.store.getSnippets()).length === 0 && !$('#toast-undo').classList.contains('hidden'));
    $('#toast-undo').click(); await wait(500);
    ok('snippet undo works', (await CC.store.getSnippets()).length === 1);
    $('#tab-all').click(); await wait(300);

    // settings
    $('#settings-btn').click(); await wait(300);
    ok('settings page opens', !$('#settings').classList.contains('hidden') && $('#chat').classList.contains('hidden'));
    ok('every setting has a switch', $$('input[data-setting]').length === 13, $$("input[data-setting]").length);
    ok('switches reflect saved settings', $('input[data-setting="showTokens"]').checked && !$('input[data-setting="autoSave"]').checked);
    ok('settings has a Theme dropdown: Auto, Light, Dark', [...$('#theme').options].map((o) => o.textContent).join() === 'Auto,Light,Dark' && $('#theme').value === 'auto' && !document.documentElement.hasAttribute('data-theme'));
    const themeBtn = $('#theme').previousElementSibling.querySelector('.dd-btn');
    themeBtn.click(); await wait(300);
    document.getElementById(themeBtn.getAttribute('aria-controls')).querySelectorAll('[role="option"]')[2].click(); await wait(600);
    ok('choosing Dark saves it and themes the page', (await CC.store.getSettings()).theme === 'dark' && document.documentElement.dataset.theme === 'dark' && getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() === '#0b0b0c', [(await CC.store.getSettings()).theme, document.documentElement.dataset.theme, getComputedStyle(document.documentElement).getPropertyValue('--bg'), $('#theme').value].join('|'));
    await CC.store.setSettings({ theme: 'light' }); await wait(600);
    ok('a theme change made elsewhere (the popup) applies live', document.documentElement.dataset.theme === 'light' && themeBtn.textContent.trim() === 'Light' && getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() === '#f5f5f7');
    change($('#theme'), 'auto'); await wait(600);
    ok('Auto removes the override', !document.documentElement.hasAttribute('data-theme') && (await CC.store.getSettings()).theme === 'auto');
    $('input[data-setting="blurPrivate"]').click(); await wait(400);
    ok('privacy blur turns on', (await CC.store.getSettings()).blurPrivate === true && document.body.classList.contains('blur-private'));
    ok('blurred previews really are blurred', getComputedStyle($('.item-preview')).filter.includes('blur'));
    $('input[data-setting="blurPrivate"]').click(); await wait(300);
    $('input[data-setting="autoSave"]').click(); await wait(300);
    ok('auto-save switch persists', (await CC.store.getSettings()).autoSave === true);
    await CC.store.putChat({ id: 'old1', title: 'Ancient chat', savedAt: Date.now() - 400 * 86400e3, updatedAt: Date.now() - 400 * 86400e3, messages: [{ role: 'user', text: 'hello', at: 1, files: [] }] });
    await CC.store.patchChat('old1', { updatedAt: Date.now() - 400 * 86400e3 });
    await wait(300);
    $('#retention').value = '30'; $('#retention').dispatchEvent(new Event('change', { bubbles: true })); await wait(600);
    ok('auto-delete removes old unstarred chats only', !(await CC.store.getChat('old1')) && !!(await CC.store.getChat('c1')) && (await CC.store.getChat('c1')).starred);
    $('#retention').value = '0'; $('#retention').dispatchEvent(new Event('change', { bubbles: true })); await wait(200);
    $('#settings-back').click(); await wait(300);
    ok('back from settings returns to the chats', !$('#settings').classList.contains('hidden') === false);

    // backup contains everything
    const backup = await CC.store.exportAll();
    ok('backup includes chats, tags and snippets', backup.chats.length === 3 && backup.chats.some((c) => (c.tags || []).includes('work')) && backup.snippets.length === 1);

    // page must not scroll sideways and must not leak unsafe markup
    ok('no horizontal page overflow', document.documentElement.scrollWidth <= innerWidth + 1, document.documentElement.scrollWidth + ' > ' + innerWidth);
    await CC.store.putChat({ id: 'evil', title: '<img src=x onerror=window.__pwn=1>', messages: [{ role: 'assistant', text: '<img src=x onerror=window.__pwn=1> [x](javascript:window.__pwn=1)', at: 1, files: [] }] });
    await wait(500); $$('.item').find((i) => i.textContent.includes('onerror')).click(); await wait(400);
    ok('hostile saved content does not execute or inject elements', !window.__pwn && !$('.messages img') && !$('.item img'));
    $('#settings-btn').click(); await wait(200);
    $('#wipe').click(); await wait(700);
    ok('delete-all wipes chats, snippets and drafts', (await CC.store.getIndex()).length === 0 && (await CC.store.getSnippets()).length === 0 && $$('.item').length === 0);
  } catch (e) { res.notes.push('EXCEPTION: ' + (e && e.stack || e)); }
  const pre = document.createElement('pre'); pre.id = 'result'; pre.textContent = JSON.stringify(res); document.body.appendChild(pre);
});
</script>`;

html = html.replace('<head>', () => '<head>' + stub).replace('</body>', () => test + '</body>');
if (mode === 'dark') html = html.replace('<head>', '<head><style>:root{color-scheme:dark}</style>');
fs.writeFileSync(path.join(out, 'lib.html'), html);
