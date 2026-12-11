// Builds a mock claude.ai incognito page or chatgpt.com temporary chat, loads the
// extension's real content scripts into it, drives the UI and writes results into <pre id="result">.
// Usage: node tests/browser-harness.js <siteDir> [light|dark] [claude|chatgpt]  (siteDir/root must be a symlink to the project)
// then serve siteDir over http and open page.html in headless Chrome (see tests/run-browser-test.sh).
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const out = process.argv[2];
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const dark = process.argv[3] === 'dark';
const SITE = process.argv[4] || 'claude';
const file = (p) => '/root/' + p; // page is served over http with ROOT mounted at /root

const bundle = manifest.content_scripts.find((c) => c.js.includes(`src/sites/${SITE}/adapter.js`));
const mainWorld = manifest.content_scripts.find((c) => c.world === 'MAIN' && c.js.includes(`src/sites/${SITE}/bridge.js`));
// The MAIN-world scripts run first (document_start), exactly like the real extension; both worlds share one page here.
const scripts = [...mainWorld.js, ...bundle.js].map((p) => `<script src="${file(p)}"></script>`).join('\n');
const html = `<!DOCTYPE html><html lang="en" data-mode="${dark ? 'dark' : 'light'}"><head><meta charset="utf-8">
<style>
 body{margin:0;font:14px system-ui;background:${dark ? '#262624' : '#f0eee6'};color:${dark ? '#eee' : '#222'}}
 .frame{margin:8px;border-radius:14px;height:610px;background:#1c1c1c;color:#eee;position:relative}
 .titlebar{padding:14px;color:#222;background:#f0eee6;margin:-8px -8px 8px}
 .center{width:640px;margin:150px auto 0}
 h1{font-weight:400;text-align:center}
 [data-testid="chat-input-grid-container"]{border:1px dashed #666;border-radius:16px;padding:16px;height:70px;background:#262624}
 .row{display:flex;flex-direction:row;align-items:center;justify-content:space-between;margin-top:8px;font-size:13px}
 .row .grp{display:flex;flex-direction:row;gap:12px}
 .ProseMirror{outline:0}
</style>
<link rel="stylesheet" href="${file('src/content/styles.css')}"><style>
 /* screenshot mode (?shot=...): a neutral, tidy chat layout for README pictures; tests never use it */
 html.shot, html.shot body{overflow:hidden}
 html.shot body{background:${dark ? '#1a1a1a' : '#f4f4f2'}}
 html.shot .titlebar{display:none}
 html.shot .frame{margin:0;border-radius:0;height:100vh;background:${dark ? '#1a1a1a' : '#f4f4f2'};color:${dark ? '#ececec' : '#1d1d1f'}}
 html.shot .center{margin-top:0;padding-top:48px}
 html.shot h1{display:none}
 html.shot .row, html.shot [data-testid="chat-input-grid-area"] > .row, html.shot form > .row{display:none !important}
 html.shot [data-testid="chat-input-grid-container"], html.shot #prompt-textarea{border:1px solid ${dark ? '#3a3a3a' : '#d9d9d6'} !important;background:${dark ? '#262626' : '#ffffff'} !important;border-radius:20px !important;box-shadow:0 1px 3px rgba(0,0,0,${dark ? '.4' : '.06'});height:auto !important;min-height:64px}
 html.shot .ProseMirror{color:${dark ? '#ececec' : '#1d1d1f'};font:15px/1.5 system-ui,sans-serif}
 html.shot .demo-chat{display:flex;flex-direction:column;gap:18px;margin:0 0 40px;font:15px/1.6 system-ui,sans-serif}
 html.shot .demo-you{align-self:flex-end;max-width:70%;padding:10px 14px;border-radius:18px;background:${dark ? '#2f2f2f' : '#e9e9e6'}}
 html.shot .demo-ai{max-width:92%}
 .demo-chat{display:none}
</style>
<script>if (/[?&]shot=/.test(location.search)) document.documentElement.classList.add('shot');</script><title>mock</title></head><body>
${SITE === 'chatgpt' ? `<div class="titlebar"><span>Temporary chat</span></div>
<div class="frame"><div class="center">
  <h1>Temporary Chat</h1>
  <div class="demo-chat"><div class="demo-you">What is the difference between a mutex and a semaphore?</div><div class="demo-ai">A mutex lets exactly one thread hold a resource at a time, and only that thread can release it. A semaphore keeps a count, so up to N threads can enter at once, and any thread can signal it. Use a mutex to protect shared state; use a semaphore to limit how many workers run together.</div></div>
  <form><div class="ProseMirror" contenteditable="true" id="prompt-textarea" role="textbox" style="min-height:48px;border:1px dashed #666;border-radius:16px;padding:16px;background:#262624"></div>
  <div class="row"><button type="button">+</button><span><button type="button">mic</button></span></div></form>
</div></div>
` : `<div class="titlebar"><span>Incognito</span></div>
<div class="frame"><div class="center">
  <h1>You’re incognito</h1>
  <div class="demo-chat"><div class="demo-you">What is the difference between a mutex and a semaphore?</div><div class="demo-ai">A mutex lets exactly one thread hold a resource at a time, and only that thread can release it. A semaphore keeps a count, so up to N threads can enter at once, and any thread can signal it. Use a mutex to protect shared state; use a semaphore to limit how many workers run together.</div></div>
  <div data-testid="chat-input-grid-container"><div data-testid="chat-input-grid-area">
    <div class="ProseMirror" contenteditable="true" role="textbox" id="composer"></div>
    <div class="row"><button>+</button><span><button>mic</button><button>wave</button></span></div>
  </div></div>
  <div class="row"><button>Project</button>
    <div class="grp"><button data-testid="model-selector-dropdown">Opus…</button><button>Manual</button></div>
  </div>
</div></div>
`}
<script>
 const mem = {};
 window.chrome = {
  storage:{local:{
    get(k,cb){cb(k===null?{...mem}:Object.fromEntries([].concat(k).filter(x=>x in mem).map(x=>[x,mem[x]])))},
    set(o,cb){Object.assign(mem,JSON.parse(JSON.stringify(o)));cb&&cb();(window.__l||[]).forEach(f=>f(Object.fromEntries(Object.keys(o).map(k=>[k,{}])),'local'))},
    remove(k,cb){[].concat(k).forEach(x=>delete mem[x]);cb&&cb();(window.__l||[]).forEach(f=>f(Object.fromEntries([].concat(k).map(x=>[x,{}])),'local'))},
    getBytesInUse(k,cb){cb(JSON.stringify(mem).length)}},
   onChanged:{addListener(f){(window.__l=window.__l||[]).push(f)}}},
  runtime:{getURL:(p)=>location.origin+'/root/'+p, sendMessage(m){(window.__msgs=window.__msgs||[]).push(m)}}
 };
</script>
${scripts}
<script>
(async () => {
  const SITE = '${SITE}', GPT = SITE === 'chatgpt';
  const CID = GPT ? 'c0ffee00-0001' : 'conv-1';
  const composerSel = GPT ? '#prompt-textarea' : '#composer';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const CC = Zen, res = { checks: {}, notes: [] };
  const ok = (name, cond, note) => { res.checks[name] = !!cond; if (!cond) res.notes.push(name + (note ? ': ' + note : '')); };
  const post = (type, payload) => CC.bridge._emit(type, payload); // what the page bridge would deliver over its port
  const rect = (el) => el.getBoundingClientRect();
  // Zen draws in its own shadow root; look there as well as in the page.
  const $ = (s) => document.querySelector(s) || CC.layer.root.querySelector(s);
  const hidden = (n) => !n || n.classList.contains('z-hidden') || n.getAttribute('data-state') === 'leaving';
  const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const cardRect = () => CC.layer.geometry.card;
  const claudeChat = (n) => ({ uuid: CID, name: 'Mock chat title', current_leaf_message_uuid: 'm' + (n - 1),
    chat_messages: Array.from({ length: n }, (_, i) => ({ uuid: 'm' + i, parent_message_uuid: i ? 'm' + (i - 1) : '00000000-0000-4000-8000-000000000000',
      sender: i % 2 ? 'assistant' : 'human', created_at: new Date().toISOString(), content: [{ type: 'text', text: (i % 2 ? 'Answer ' : 'Question ') + i }] })) });
  const gptChat = (n) => ({ conversation_id: CID, title: 'Mock chat title', current_node: 'm' + (n - 1),
    mapping: Object.fromEntries(Array.from({ length: n }, (_, i) => ['m' + i, { id: 'm' + i, parent: i ? 'm' + (i - 1) : null,
      message: { author: { role: i % 2 ? 'assistant' : 'user' }, recipient: 'all', create_time: Date.now() / 1000, metadata: i % 2 ? { model_slug: 'gpt-5' } : {},
        content: { content_type: 'text', parts: [(i % 2 ? 'Answer ' : 'Question ') + i] } } }])) });
  const chat = GPT ? gptChat : claudeChat;
  const typeInto = async (text) => { const c = $(composerSel); c.textContent = text; c.dispatchEvent(new Event('input', { bubbles: true })); await wait(350); };
  try {
    await wait(900);
    ok('page bridge connected over its private port', !!CC.bridge.port && !!window.__zen);

    let usage = null;
    if (!GPT) {
    // ---- usage bars sit on their own full-width row ----
    post('cc:message_limit', { windows: { '5h': { utilization: 0.12, resets_at: Date.now() / 1000 + 5640 }, '7d': { utilization: 0.33, resets_at: Date.now() / 1000 + 432000 } } });
    await wait(300);
    const hud = $('.z-hud');
    usage = hud;
    ok('status pill visible on the message box', hud && !hidden(hud), JSON.stringify({ cls: hud.className, st: hud.getAttribute('data-state'), card: cardRect(), text: CC.hud.text(), r: rect(hud) }));
    ok('status pill shows the session %', /12%/.test(hud.textContent), hud.textContent);
    ok('status pill sits above the message box without covering it', cardRect() && rect(hud).bottom <= cardRect().top + 1 && !overlaps(rect(hud), cardRect()), JSON.stringify([rect(hud), cardRect()]));
    ok('status pill lines up within the width of the message box', rect(hud).left >= cardRect().left - 1 && rect(hud).right <= cardRect().right + 1, JSON.stringify({ r: rect(hud), card: cardRect() }));
    ok('status pill covers none of the page text (the greeting stays readable)', !CC.layer.busy(rect(hud)), JSON.stringify(rect(hud)));
    ok('status pill lives in Zen layer, not in the site markup', !document.querySelector('.z-hud') && !document.querySelector('[data-testid="chat-input-grid-container"] .z-hud'));
    hud.click(); await wait(400);
    const hpop = $('.z-hudPop');
    ok('clicking the pill opens a breakdown with session and weekly bars', !hidden(hpop) && /Session \\(5 hours\\)/.test(hpop.textContent) && /Weekly \\(7 days\\)/.test(hpop.textContent) && hpop.querySelectorAll('.z-track').length >= 2, hpop.textContent.slice(0, 200));
    ok('the breakdown stays inside the viewport', rect(hpop).top >= 0 && rect(hpop).left >= 0 && rect(hpop).right <= innerWidth);
    hud.click(); await wait(300);
    ok('clicking the pill again closes the breakdown', hidden(hpop));
    ok('badge message sent', (window.__msgs || []).some((m) => m.type === 'cc:badge' && m.text === '12'), JSON.stringify(window.__msgs));
    ok('no alert at 12% usage', !/limit at/.test(CC.toast.current?.() || ''));

    }

    // ---- the Zen button: one small circle, plus a Save chip in incognito ----
    const launch = $('.z-dock'), fab = $('.z-fab'), chip = $('.z-chip');
    ok('Zen button shown', !!launch && !!fab);
    const lr = rect(launch);
    ok('button fully inside viewport', lr.left >= 0 && lr.right <= innerWidth && lr.bottom <= innerHeight && lr.top >= 0, JSON.stringify(lr));
    ok('button is a 32px circle', fab.offsetWidth === 32 && fab.offsetHeight === 32, fab.offsetWidth + 'x' + fab.offsetHeight);
    ok('the Zen button never covers the message box', !overlaps(rect(launch), cardRect()), JSON.stringify([rect(launch), cardRect()]));
    ok('Save chip stays on one line', rect(chip).height < 46, rect(chip).height);
    ok('Save disabled before first message', chip.disabled);
    ok('logo is drawn (ensō svg inside the button)', !!fab.querySelector('svg path') && !!fab.querySelector('svg circle'));

    // ---- save flow ----
    let convo = chat(2);
    CC.site.fetchConversation = async () => convo;
    post('cc:generation_start', { orgId: 'org-1', conversationId: CID, temporary: true });
    await wait(200);
    ok('Save enabled once chat has an id', !chip.disabled);
    chip.click();
    await wait(400);
    const overlay = $('.z-overlay');
    ok('title dialog opens', overlay && !hidden(overlay));
    const input = overlay.querySelector('input');
    ok('title is pre-filled from the site', input.value === 'Mock chat title', input.value);
    ok('title input focused', CC.layer.root.activeElement === input);
    input.value = 'My test title';
    overlay.querySelector('.z-btn--primary').click();
    await wait(500);
    const saved = JSON.parse(JSON.stringify(await CC.store.getChat(CID)));
    ok('chat stored with chosen title', saved && saved.title === 'My test title', saved && saved.title);
    ok('chat stored with 2 messages', saved && saved.messages.length === 2);
    ok('dialog closed after save', hidden(overlay));
    ok('chip shows saved state', /Saved · 2/.test(chip.textContent), chip.textContent);

    // ---- live sync keeps the user title ----
    convo = chat(4);
    post('cc:generation_end', { orgId: 'org-1', conversationId: CID });
    await wait(1600);
    const synced = await CC.store.getChat(CID);
    ok('new replies are synced automatically', synced.messages.length === 4, synced.messages.length);
    ok('synced chat keeps the renamed title', synced.title === 'My test title', synced.title);

    // ---- keyboard shortcut ----
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', ctrlKey: true, shiftKey: true, bubbles: true }));
    await wait(500);
    ok('Ctrl+Shift+S refreshes the saved chat and reports back', /Updated|up to date/.test(CC.toast.current()), CC.toast.current());
    ok('the toast floats above the message box, not on it', !overlaps(rect($('.z-toast')), cardRect()), JSON.stringify([rect($('.z-toast')), cardRect()]));

    // ---- every other path that keeps a saved chat in sync ----
    CC.site.fetchConversation = async () => { throw new Error('this path must not need a request'); };
    post('cc:conversation', { orgId: 'org-1', conversationId: CID, data: chat(6) });
    await wait(700);
    ok('conversation the page loaded is synced with no extra request', (await CC.store.getChat(CID)).messages.length === 6);
    CC.site.fetchConversation = async () => chat(8);
    CC.incognito.pollMs = 400; CC.incognito._schedulePoll();
    await wait(1600);
    ok('periodic check catches messages the other paths missed', (await CC.store.getChat(CID)).messages.length === 8);
    ok('chip shows the live message count', /Saved · 8/.test(chip.textContent), chip.textContent);
    ok('still one thread, not duplicates', (await CC.store.getIndex()).filter((m) => m.id === CID).length === 1);
    CC.incognito.pollMs = 600000;

    // ---- Save still works when the site will not hand the chat back (incognito chats can be locked) ----
    {
      const FID = GPT ? 'c0ffee00-0f0f' : 'conv-fallback';
      CC.incognito.noteSession({ conversationId: FID, isTemporary: true });
      CC.incognito.onTurn({ conversationId: FID, orgId: 'org-1', prompt: 'A private question', reply: 'A private answer' });
      let slow = null;
      CC.site.fetchConversation = () => new Promise((_, rej) => { slow = rej; });
      await wait(150);
      ok('Save is ready as soon as the chat has an id', !chip.disabled);
      chip.click();
      await wait(120);
      ok('the Save dialog opens at once, without waiting for the site', !hidden($('.z-overlay')));
      ok('its title comes from what Zen saw', $('.z-overlay input').value === 'A private question', $('.z-overlay input').value);
      slow(new Error('Claude returned 404'));
      CC.site.fetchConversation = async () => { throw new Error('Claude returned 404'); };
      $('.z-overlay .z-btn--primary').click();
      await wait(600);
      const fb = await CC.store.getChat(FID);
      ok('the chat is saved from the turns Zen saw when the site refuses it', fb && fb.messages.length === 2 && fb.messages[1].text === 'A private answer' && fb.url && fb.site === SITE, JSON.stringify(fb));
      ok('and the dialog closes', hidden($('.z-overlay')));
      CC.incognito.noteSession({ conversationId: CID });
      await wait(300);
    }

    // ---- Worst case: no chat id, no stream, the site refuses: Save reads the chat from the page itself ----
    {
      const host = document.createElement('div'); host.id = 'onscreen';
      const u = document.createElement('div'), a = document.createElement('div');
      if (GPT) { u.setAttribute('data-message-author-role', 'user'); a.setAttribute('data-message-author-role', 'assistant'); }
      else { u.setAttribute('data-testid', 'user-message'); a.className = 'font-claude-response'; }
      u.textContent = 'What is on screen?'; a.textContent = 'Exactly this answer.';
      host.append(u, a); document.querySelector('.center').prepend(host);
      CC.incognito.current = null; CC.incognito.saved = false;
      CC.site.fetchConversation = async () => { throw new Error('Claude returned 404'); };
      CC.incognito._scan(); CC.incognito._renderSave(); await wait(100);
      ok('with no chat id, Save is still ready when messages are on screen', !chip.disabled, chip.title);
      chip.click(); await wait(200);
      ok('the Save dialog opens, titled from the first message on screen', !hidden($('.z-overlay')) && $('.z-overlay input').value === 'What is on screen?', $('.z-overlay input').value);
      $('.z-overlay .z-btn--primary').click(); await wait(600);
      const all = await CC.store.getIndex();
      const local = all.find((m) => m.id.startsWith('local-'));
      const got = local && (await CC.store.getChat(local.id));
      ok('the chat is saved from the page under a local id', got && got.messages.length === 2 && got.messages[0].role === 'user' && got.messages[1].text === 'Exactly this answer.', JSON.stringify(got));
      host.remove();
      CC.incognito.noteSession({ conversationId: CID });
      await wait(300);
    }

    // ---- privacy: nothing typed in incognito is written for draft rescue ----
    await typeInto('This is a private incognito message that is long enough');
    await wait(2200);
    ok('incognito text is never stored by draft rescue', (await CC.store.getDraft()) === null);

    // ---- panel: first run shows the Guide; four tabs ----
    CC.state.tokens = GPT ? 100000 : 160000;
    fab.click();
    await wait(500);
    const panel = $('.z-panel');
    const tabBtn = (name) => [...panel.querySelectorAll('.z-tab')].find((b) => b.textContent === name);
    const goTab = async (name) => { tabBtn(name).click(); await wait(350); };
    ok('panel opens next to the button and never covers it', panel && !hidden(panel) && !overlaps(rect(panel), rect(fab)) && rect(panel).bottom <= innerHeight, panel && JSON.stringify([rect(panel), rect(fab), CC.layer.geometry.card, innerHeight]));
    ok('panel stays inside the viewport', rect(panel).left >= 0 && rect(panel).top >= 0, JSON.stringify(rect(panel)));
    ok('first time, the panel opens on the Guide tab', tabBtn('Guide').getAttribute('aria-selected') === 'true' && /Open or close this panel any time with Alt\\s*C/.test(panel.textContent), panel.textContent.slice(0, 160));
    ok('the Guide says where each feature lives', /Quote selected text/.test(panel.textContent) && /Insert the last answer/.test(panel.textContent) && /Panic hide/.test(panel.textContent));
    ok('the Guide only lists features for this site', GPT ? !/Usage bars, reset timer/.test(panel.textContent) && /Which model answered/.test(panel.textContent) : /Usage bars, reset timer/.test(panel.textContent) && !/Which model answered/.test(panel.textContent));
    ok('the Guide is remembered as seen', (await CC.store.getSettings()).tourSeen === true);
    ok('four clearly named tabs', [...panel.querySelectorAll('.z-tab')].map((b) => b.textContent).join() === 'Now,Insert,Saved,Guide');

    await goTab('Now');
    ok('context meter shows tokens and turns amber at 80%', /(160|100),000/.test(panel.textContent) && !!panel.querySelector('.z-fill[data-tone="warn"]'));
    const handoff = [...panel.querySelectorAll('button')].find((b) => /handoff request/i.test(b.textContent));
    ok('handoff-request button is highlighted when the chat is long', handoff && handoff.classList.contains('z-btn--primary'));
    ok('quick actions include copy last answer and download chat', /Copy last answer/.test(panel.textContent) && /Download chat/.test(panel.textContent));
    ok('quick actions show the saved status for this chat', /Saved · 8/.test(panel.textContent), panel.textContent.slice(0, 240));
    ok('quick actions include library and hide-page', /Open library/.test(panel.textContent) && /Hide page/.test(panel.textContent));

    // ---- Insert tab: move things into the message box ----
    post('cc:conversation', { orgId: 'org-1', conversationId: CID, data: chat(6) });
    await wait(500);
    ok('the open conversation is available to the Insert tab', CC.state.chat && CC.state.chat.messages.length === 6, CC.state.chat && CC.state.chat.messages.length);
    await goTab('Insert');
    const row = (re) => [...panel.querySelectorAll('.z-item')].find((b) => re.test(b.textContent));
    const off = (b) => b.getAttribute('aria-disabled') === 'true';
    ok('Insert tab lists helpers with what they will insert', /Answer 5/.test(row(/Last answer/).textContent) && !off(row(/Last answer/)));
    ok('selection helper is disabled until you select text', off(row(/text I selected/)));
    ok('your earlier prompts in this chat are offered again', /Your earlier prompts/i.test(panel.textContent) && !!row(/^Question 2/), panel.textContent.slice(0, 300));
    // keyboard: / jumps to search, arrows move, Enter runs
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, composed: true, cancelable: true })); await wait(50);
    ok('/ jumps to the search box', CC.layer.root.activeElement === panel.querySelector('.z-find input'));
    panel.querySelector('.z-find input').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true })); await wait(50);
    ok('arrow keys move into the list', CC.layer.root.activeElement?.classList.contains('z-item'));
    row(/Last answer, as a quote/).click(); await wait(500);
    ok('Last answer goes into the message box as a quote', /> ?Answer 5/.test($(composerSel).textContent) || /Answer 5/.test($(composerSel).textContent), $(composerSel).textContent);
    ok('panel closes after inserting so you can keep typing', hidden(panel));
    await typeInto('');
    fab.click(); await wait(400); await goTab('Insert');
    row(/Last 3 messages/).click(); await wait(500);
    ok('Last 3 messages go in with who said what', /You: Question 4/.test($(composerSel).textContent) && new RegExp((GPT ? 'ChatGPT' : 'Claude') + ': Answer 5').test($(composerSel).textContent), $(composerSel).textContent);
    await typeInto('');

    // select text on the page: a Quote button appears and quotes it
    const quoteHost = document.createElement('p'); quoteHost.id = 'quote-host'; quoteHost.textContent = 'Please quote this sentence'; quoteHost.style.cssText = 'position:absolute;top:60px;left:40px;color:#fff;font-size:20px;z-index:3'; document.body.appendChild(quoteHost);
    { const r = document.createRange(); r.selectNodeContents(quoteHost); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
    CC.quote.update(); await wait(100);
    const qb = $('.z-quote');
    ok('a Quote button appears when text is selected', qb && !hidden(qb) && rect(qb).left >= 0 && rect(qb).top >= 0 && rect(qb).right <= innerWidth, qb && JSON.stringify(rect(qb)));
    qb.click(); await wait(500);
    ok('Quote puts the selection in the message box as a quote', /Please quote this sentence/.test($(composerSel).textContent), $(composerSel).textContent);
    ok('the Quote button goes away afterwards', hidden(qb));
    ok('selected text is offered in the Insert tab for a while', CC.quote.last() === 'Please quote this sentence');
    quoteHost.remove();
    await typeInto('');

    // ---- Saved tab: continue an older chat inside the message box ----
    fab.click(); await wait(400); await goTab('Saved');
    ok('Saved tab lists saved chats', /My test title/.test(panel.textContent), panel.textContent.slice(0, 200));
    panel.querySelector('.z-savedItem').click(); await wait(700);
    ok('a saved chat can be added to the message as context', /Below is a transcript/.test($(composerSel).textContent) && /Ready\./.test($(composerSel).textContent) && /Question 0/.test($(composerSel).textContent), $(composerSel).textContent.slice(0, 160));
    await typeInto('');

    // ---- snippets: save from draft, insert, variables ----
    await typeInto('Summarise this for me');
    fab.click(); await wait(400); await goTab('Insert');
    [...panel.querySelectorAll('.z-link')].find((b) => /Save my draft/.test(b.textContent)).click();
    await wait(500);
    let snips = await CC.store.getSnippets();
    ok('current draft saved as a snippet', snips.length === 1 && snips[0].body === 'Summarise this for me', JSON.stringify(snips));
    await typeInto('');
    await wait(900);
    await goTab('Insert');
    const sfind = panel.querySelector('.z-find input'); sfind.value = 'summarise'; sfind.dispatchEvent(new Event('input'));
    await wait(200);
    ok('the Insert tab search narrows the list', panel.querySelectorAll('.z-item').length >= 1 && panel.querySelectorAll('.z-item').length < 8, panel.querySelectorAll('.z-item').length);
    [...panel.querySelectorAll('.z-item')].find((b) => /Summarise this for me/.test(b.textContent) && !/summar(y|ise) this chat/i.test(b.textContent)).click();
    await wait(500);
    ok('clicking a snippet inserts it into the message box', $(composerSel).textContent.includes('Summarise this for me'), $(composerSel).textContent);
    ok('panel closes after inserting', hidden(panel));
    sfind.value = '';

    await CC.store.saveSnippet({ title: 'Explain topic', body: 'Explain {{topic}} to a {{audience}} on {{date}}.' });
    await typeInto('');
    fab.click(); await wait(400); await goTab('Insert');
    row(/explain-topic/).click();
    await wait(300);
    const form = panel.querySelector('.z-form');
    ok('snippet with variables asks for the values', form && form.querySelectorAll('input').length === 2, form && form.querySelectorAll('input').length);
    form.querySelector('input[name="topic"]').value = 'mutexes';
    form.querySelector('input[name="audience"]').value = 'beginner';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await wait(500);
    const inserted = $(composerSel).textContent;
    ok('variables are filled in and {{date}} expanded', /Explain mutexes to a beginner on [A-Z][a-z]+ [0-9]/.test(inserted) && !/\{\{/.test(inserted), inserted);
    await typeInto('');

    // Alt+C opens and closes the panel from the keyboard
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', altKey: true, bubbles: true })); await wait(500);
    ok('Alt+C opens the panel', !hidden(panel));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', altKey: true, bubbles: true })); await wait(200);
    ok('Alt+C closes it again', hidden(panel));

    // ---- snippet codes: type {{code}} and it becomes the saved text before you send ----
    await CC.store.saveSnippet({ code: 'review', body: 'Review {{what}} for bugs on {{date}}.' });
    await wait(400);
    const boxText = () => $(composerSel).textContent;
    await typeInto('Please {{review}} thanks');
    await wait(700);
    ok('typing {{review}} swaps in the saved snippet', /^Please Review \{\{what\}\} for bugs on [A-Z][a-z]+ [0-9]+, 20[0-9]+\. thanks$/.test(boxText()) && !/\{\{review\}\}/.test(boxText()), boxText());
    await typeInto('keep {{nope}} here');
    await wait(700);
    ok('a code that is not saved is left alone', boxText() === 'keep {{nope}} here', boxText());
    await typeInto('twice {{ Review }} and {{review}}');
    await wait(900);
    ok('codes are forgiving about spaces and capitals, and several can be used at once', (boxText().match(/Review \{\{what\}\}/g) || []).length === 2 && !/\{\{ ?[Rr]eview ?\}\}/.test(boxText()), boxText());
    // Enter must not send a message that still has a code in it
    $(composerSel).textContent = 'send {{review}}'; // no input event: the code is still there when Enter is pressed
    const enter1 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    $(composerSel).dispatchEvent(enter1);
    await wait(700);
    ok('Enter does not send while a code is still in the message; it fills it in first', enter1.defaultPrevented && /Review \{\{what\}\}/.test(boxText()) && !/\{\{review\}\}/.test(boxText()), boxText());
    const enter2 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    $(composerSel).dispatchEvent(enter2);
    ok('a second Enter goes through as normal', !enter2.defaultPrevented);
    await CC.store.setSettings({ expandSnippets: false }); await wait(400);
    await typeInto('off {{review}}'); await wait(700);
    ok('the switch turns snippet codes off', boxText() === 'off {{review}}', boxText());
    await CC.store.setSettings({ expandSnippets: true }); await wait(300);
    await typeInto('');

    if (/[?&]shot/.test(location.search)) { // screenshot mode: stop with everything visible
      await CC.store.saveSnippet({ title: 'Review my code', body: 'Review this code for bugs, readability and edge cases.' });
      await typeInto('Explain the difference between a mutex and a semaphore');
      const shotTab = (location.search.match(/shot=(guide|insert|saved)/) || [])[1];
      if (shotTab) { fab.click(); await wait(500); [...$('.z-panel').querySelectorAll('.z-tab')].find((b) => b.textContent.toLowerCase() === shotTab)?.click(); await wait(600); CC.layer.root.activeElement?.blur(); throw new Error('__SHOT__'); }
      if (/shot=dialog/.test(location.search)) { CC.incognito.saved = false; CC.incognito._openDialog(); await wait(600); throw new Error('__SHOT__'); }
      if (/shot=hud/.test(location.search)) { CC.toast('Saved · 8 messages'); await wait(900); throw new Error('__SHOT__'); }
      fab.click(); await wait(500); [...$('.z-panel').querySelectorAll('.z-tab')].find((b) => b.textContent === 'Now')?.click(); await wait(500); CC.layer.root.activeElement?.blur(); await wait(100); throw new Error('__SHOT__');
    }

    if (!GPT) {
    // ---- usage alerts ----
    const R5 = Date.now() / 1000 + 3000, R7 = Date.now() / 1000 + 432000;
    post('cc:message_limit', { windows: { '5h': { utilization: 0.86, resets_at: R5 }, '7d': { utilization: 0.33, resets_at: R7 } } });
    await wait(400);
    ok('alert appears at 80%', /Session limit at 86%/.test(CC.toast.current()), CC.toast.current());
    ok('the pill turns amber past 80%', $('.z-hud [data-seg="session"]')?.dataset.tone === 'warn');
    post('cc:message_limit', { windows: { '5h': { utilization: 0.87, resets_at: R5 }, '7d': { utilization: 0.33, resets_at: R7 } } });
    $('.z-toast span').textContent = '';
    await wait(400);
    ok('no repeat alert in the same band', $('.z-toast span').textContent === '');
    post('cc:message_limit', { windows: { '5h': { utilization: 0.96, resets_at: R5 }, '7d': { utilization: 0.33, resets_at: R7 } } });
    await wait(400);
    ok('second alert at 95%', /Session limit at 96%/.test(CC.toast.current()), CC.toast.current());

    }

    // ---- draft counter ----
    await typeInto('hello there this is my draft message');
    const draftSeg = CC.hud.get('draft');
    ok('draft counter shows tokens + words in the status pill', draftSeg && /draft/i.test(CC.hud.text()) && /tokens/.test(draftSeg.title) && /7 words/.test(draftSeg.title), draftSeg && draftSeg.title);
    ok('the old bottom-left counter is gone (it collided with the site sidebar)', !document.querySelector('.cc-draft') && !$('.cc-draft'));
    await typeInto('');
    await wait(1200);
    ok('draft counter hides when composer is empty', !CC.hud.get('draft'));

    if (!GPT) {
    // ---- settings switch things off live ----
    await CC.store.setSettings({ showUsage: false, showDraft: false });
    await wait(300);
    ok('usage hides when switched off', !CC.hud.get('session'));
    await CC.store.setSettings({ showUsage: true });
    await wait(300);
    ok('usage returns when switched on', !!CC.hud.get('session'));

    }

    // ---- navigation resets state ----
    history.pushState(null, '', GPT ? '/c/c0ffee00-0002?temporary-chat=true' : '/chat/another-id?incognito');
    await wait(500);
    ok('new chat does not inherit old saved state', /^Save$/.test(chip.textContent.trim()), chip.textContent);

    // ---- leaving incognito: button stays, Save chip goes ----
    $('.titlebar span').textContent = 'Chat'; document.querySelector('h1').textContent = 'Good evening'; // the site drops its incognito heading too
    history.pushState(null, '', GPT ? '/' : '/new');
    await wait(2200);
    ok('button stays outside incognito but the Save chip is hidden', !hidden($('.z-dock')) && getComputedStyle($('.z-chip')).display === 'none');

    // ---- shared-account banner on a new normal chat ----
    const banner = $('.z-shared');
    ok('banner warns on a new normal chat', banner && !hidden(banner) && /everyone/.test(banner.textContent), banner && banner.className);
    ok('banner floats above the message box without covering it', !overlaps(rect(banner), cardRect()), JSON.stringify([rect(banner), cardRect()]));
    const goBtn = banner.querySelector('.z-btn--primary');
    ok('banner offers a private chat for this site', /private chat/.test(goBtn.textContent), goBtn.textContent);
    ok('banner stays inside the viewport', rect(banner).left >= 0 && rect(banner).right <= innerWidth && rect(banner).top >= 0, JSON.stringify(rect(banner)));
    banner.querySelector('.z-iconBtn').click();
    await wait(1300);
    ok('dismissed banner stays dismissed', hidden(banner));
    history.pushState(null, '', GPT ? '/c/c0ffee00-0003' : '/chat/some-normal-chat');
    await wait(1300);
    ok('no banner inside an existing chat', hidden(banner));
    history.pushState(null, '', GPT ? '/' : '/new');
    await wait(1300);

    // ---- draft rescue works outside incognito ----
    await typeInto('A long message I would hate to lose if the tab crashed');
    await wait(2300);
    ok('unsent message is kept outside incognito', ((await CC.store.getDraft()) || {}).text === 'A long message I would hate to lose if the tab crashed');
    await typeInto('');
    await wait(1300);
    ok('draft is cleared once the message is sent or deleted', (await CC.store.getDraft()) === null);
    await CC.store.setDraft('Recover me after a crash please');
    $('.z-fab').click(); await wait(500); [...$('.z-panel').querySelectorAll('.z-tab')].find((b) => b.textContent === 'Now').click(); await wait(400);
    ok('panel offers to restore an unsent message after a reload', /Unsent message found/.test($('.z-panel').textContent) && /Recover me/.test($('.z-panel').textContent));
    [...$('.z-panel').querySelectorAll('button')].find((b) => b.textContent === 'Restore').click();
    await wait(400);
    ok('restore puts it back in the message box', $(composerSel).textContent.includes('Recover me after a crash'), $(composerSel).textContent);

    await CC.store.setSettings({ dockEverywhere: false });
    await wait(2200);
    ok('button disappears when switched off outside incognito', hidden($('.z-dock')));

    // ---- Panic hide covers Zen too ----
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'H', ctrlKey: true, shiftKey: true, bubbles: true }));
    await wait(100);
    ok('Ctrl+Shift+H blurs the page and hides Zen', document.documentElement.classList.contains('cc-panic') && CC.layer.host.hasAttribute('data-panic'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'H', ctrlKey: true, shiftKey: true, bubbles: true }));
    await wait(100);
    ok('pressing it again shows everything', !document.documentElement.classList.contains('cc-panic') && !CC.layer.host.hasAttribute('data-panic'));
  } catch (e) { if (e.message !== '__SHOT__') res.notes.push('EXCEPTION: ' + (e && e.stack || e)); }
  const pre = document.createElement('pre'); pre.id = 'result';
  pre.textContent = JSON.stringify(res); document.body.appendChild(pre);
  document.title = 'DONE';
})();
</script>
</body></html>`;
fs.writeFileSync(path.join(out, 'page.html'), html);
