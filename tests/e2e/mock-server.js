// A fake claude.ai and chatgpt.com on one local HTTPS server. It speaks just enough of each site's
// protocol (completion stream, conversation JSON, usage, auth) for the real extension to run against it.
// Chrome is pointed at it with --host-resolver-rules, so the extension sees the real hostnames.
const https = require('https');
const fs = require('fs');
const path = require('path');

const ORG = 'org-1';
const CLAUDE_CONV = '11111111-2222-4333-8444-555555555555';
const GPT_CONV = '99999999-aaaa-4bbb-8ccc-dddddddddddd';

const claudePage = (incognito) => `<!doctype html><html lang="en" data-mode="light"><head><meta charset="utf-8"><title>Claude</title>
<style>body{font:14px system-ui;margin:0}#main{max-width:640px;margin:60px auto}.ProseMirror{border:1px solid #999;min-height:60px;padding:10px;border-radius:12px}
.bar{display:flex;justify-content:space-between;margin-top:8px}</style></head><body>
<div id="main"><header><button data-testid="chat-menu-trigger">Menu</button> ${incognito ? '<span>Incognito chat</span>' : ''}</header>
<h1>${incognito ? 'You’re incognito' : 'How can I help?'}</h1><div id="log"></div>
<div data-testid="chat-input-grid-container"><div data-testid="chat-input-grid-area">
<div class="ProseMirror" contenteditable="true" role="textbox" data-testid="chat-input" id="composer"></div>
<div class="bar"><button id="send">Send</button><span><button data-testid="model-selector-dropdown">Opus</button></span></div></div></div></div>
<script>
let conv = location.pathname.startsWith('/chat/') ? location.pathname.split('/')[2] : ${JSON.stringify(CLAUDE_CONV)}; window.__done = 0;
if (location.pathname.startsWith('/chat/')) fetch('/api/organizations/${ORG}/chat_conversations/' + conv + '?tree=True&rendering_mode=messages&render_all_tools=true', { credentials: 'include' }).then((r) => r.ok ? r.json() : null);
document.getElementById('send').onclick = async () => {
  const text = document.getElementById('composer').innerText.trim(); if (!text) return;
  document.getElementById('composer').innerText = '';
  const res = await fetch('/api/organizations/${ORG}/chat_conversations/' + conv + '/completion', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: text }) });
  const body = await res.text(); document.getElementById('log').textContent += body.length;
  if (location.pathname.startsWith('/chat/') === false) history.pushState(null, '', '/chat/' + conv);
  await fetch('/api/organizations/${ORG}/chat_conversations/' + conv + '?tree=True&rendering_mode=messages&render_all_tools=true', { credentials: 'include' }).then((r) => r.json());
  window.__done++;
};
</script></body></html>`;

const gptPage = (temporary) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>ChatGPT</title>
<style>body{font:14px system-ui;margin:0}#main{max-width:640px;margin:60px auto}#prompt-textarea{border:1px solid #999;min-height:60px;padding:10px;border-radius:12px}</style></head><body>
<div id="main"><h1>${temporary ? 'Temporary Chat' : 'What can I help with?'}</h1>
<div class="ProseMirror" contenteditable="true" id="prompt-textarea" role="textbox"></div><button id="send">Send</button></div>
<script>
window.__done = 0; let conv = location.pathname.startsWith('/c/') ? location.pathname.split('/')[2] : null;
if (conv) fetch('/backend-api/conversation/' + conv, { headers: { Authorization: 'Bearer test-token', 'OAI-Device-Id': 'dev-123' } });
document.getElementById('send').onclick = async () => {
  const text = document.getElementById('prompt-textarea').innerText.trim(); if (!text) return;
  document.getElementById('prompt-textarea').innerText = '';
  const res = await fetch('/backend-api/conversation', { method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: 'Bearer test-token', 'OAI-Device-Id': 'dev-123' },
    body: JSON.stringify({ action: 'next', conversation_id: conv, history_and_training_disabled: ${temporary ? 'true' : 'false'}, messages: [{ author: { role: 'user' }, content: { content_type: 'text', parts: [text] } }] }) });
  const body = await res.text(); const m = body.match(/"conversation_id": ?"([^"]+)"/); if (m) conv = m[1];
  window.__done++;
};
</script></body></html>`;

function start(port, certDir) {
	const state = {
		claude: { messages: [], leaf: null, n: 0, requests: [], temporary: true },
		gpt: { messages: [], n: 0, requests: [], forbid: 0 }
	};
	const reset = () => {
		state.claude = { messages: [], leaf: null, n: 0, requests: [], temporary: true };
		state.gpt = { messages: [], n: 0, requests: [], forbid: 0 };
	};

	const server = https.createServer(
		{ key: fs.readFileSync(path.join(certDir, 'key.pem')), cert: fs.readFileSync(path.join(certDir, 'cert.pem')) },
		async (req, res) => {
			const host = (req.headers.host || '').split(':')[0];
			const url = new URL(req.url, `https://${host}`);
			const json = (obj, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
			const html = (body) => { res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': `lastActiveOrg=${ORG}; Path=/` }); res.end(body); };
			const readBody = () => new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });

			if (host === 'claude.ai') {
				const c = state.claude;
				c.requests.push(`${req.method} ${url.pathname}${url.search}`);
				if (url.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
				if (url.pathname === '/new' || url.pathname === '/') { c.temporary = url.searchParams.has('incognito'); return html(claudePage(c.temporary)); }
				if (url.pathname.startsWith('/chat/')) return html(claudePage(true));
				if (url.pathname === `/api/organizations/${ORG}/usage`) return json({ five_hour: { utilization: 12, resets_at: new Date(Date.now() + 3 * 3600e3).toISOString() }, seven_day: { utilization: 33, resets_at: new Date(Date.now() + 4 * 86400e3).toISOString() } });
				if (url.pathname === `/api/organizations/${ORG}/chat_conversations/${CLAUDE_CONV}/completion` && req.method === 'POST') {
					const { prompt } = JSON.parse((await readBody()) || '{}');
					const mk = (sender, text) => {
						const uuid = `m${++c.n}`;
						c.messages.push({ uuid, parent_message_uuid: c.leaf || '00000000-0000-4000-8000-000000000000', sender, created_at: new Date().toISOString(), content: [{ type: 'text', text }], attachments: [], files: [] });
						c.leaf = uuid;
					};
					mk('human', prompt);
					mk('assistant', `Reply to: ${prompt}`);
					res.writeHead(200, { 'content-type': 'text/event-stream' });
					res.write(`event: message_start\ndata: ${JSON.stringify({ type: 'message_start' })}\n\n`);
					res.write(`event: message_limit\ndata: ${JSON.stringify({ type: 'message_limit', message_limit: { type: 'within_limit', windows: { '5h': { utilization: 0.2, resets_at: Math.floor(Date.now() / 1000) + 10000 }, '7d': { utilization: 0.4, resets_at: Math.floor(Date.now() / 1000) + 400000 } } } })}\n\n`);
					await new Promise((r) => setTimeout(r, 150));
					res.write(`event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`);
					return res.end();
				}
				if (url.pathname.startsWith(`/api/organizations/${ORG}/chat_conversations/`) && !url.pathname.includes(CLAUDE_CONV)) return json({ error: { type: 'not_found_error' } }, 404);
				if (url.pathname === `/api/organizations/${ORG}/chat_conversations/${CLAUDE_CONV}`) {
					return json({ uuid: CLAUDE_CONV, name: c.messages.length ? 'Haiku request' : '', model: 'claude-test', is_temporary: c.temporary, current_leaf_message_uuid: c.leaf, chat_messages: c.messages });
				}
				res.writeHead(404); return res.end('not found');
			}

			if (host === 'chatgpt.com') {
				const g = state.gpt;
				g.requests.push(`${req.method} ${url.pathname}${url.search}`);
				if (url.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
				if (url.pathname === '/' || url.pathname.startsWith('/c/')) return html(gptPage(url.searchParams.get('temporary-chat') === 'true'));
				if (url.pathname === '/api/auth/session') return json({ accessToken: 'test-token' });
				if (url.pathname === '/backend-api/conversation' && req.method === 'POST') {
					const body = JSON.parse((await readBody()) || '{}');
					const text = body.messages?.[0]?.content?.parts?.[0] || '';
					const mk = (role, t) => g.messages.push({ id: `g${++g.n}`, role, text: t, model: role === 'assistant' ? 'gpt-test' : undefined, time: Date.now() / 1000 });
					mk('user', text); mk('assistant', `GPT reply to: ${text}`);
					res.writeHead(200, { 'content-type': 'text/event-stream' });
					res.write(`data: ${JSON.stringify({ v: { message: { id: 'x' }, conversation_id: GPT_CONV }, c: 0 })}\n\n`);
					await new Promise((r) => setTimeout(r, 150));
					res.write(`data: ${JSON.stringify({ type: 'message_stream_complete', conversation_id: GPT_CONV })}\n\n`);
					res.write('data: [DONE]\n\n');
					return res.end();
				}
				if (url.pathname.startsWith('/backend-api/conversation/') && !url.pathname.endsWith(GPT_CONV)) return json({ detail: 'Conversation not found' }, 404);
				if (url.pathname === `/backend-api/conversation/${GPT_CONV}`) {
					// like the real backend, refuse requests that lack the page's own identifying headers
					if (req.headers.authorization !== 'Bearer test-token' || !req.headers['oai-device-id']) { g.forbid++; return json({ detail: 'forbidden' }, 403); }
					const mapping = { root: { id: 'root', parent: null, message: null } };
					let prev = 'root';
					for (const m of g.messages) {
						mapping[m.id] = { id: m.id, parent: prev, message: { author: { role: m.role }, recipient: 'all', create_time: m.time, metadata: m.model ? { model_slug: m.model } : {}, content: { content_type: 'text', parts: [m.text] } } };
						prev = m.id;
					}
					return json({ conversation_id: GPT_CONV, title: g.messages.length ? 'Temp chat title' : '', current_node: prev, mapping });
				}
				res.writeHead(404); return res.end('not found');
			}
			res.writeHead(404); res.end('unknown host');
		}
	);
	return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ server, state, reset })));
}

module.exports = { start, ORG, CLAUDE_CONV, GPT_CONV };
