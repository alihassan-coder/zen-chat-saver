// Page-world part of the Claude site: observes claude.ai's own requests.
// It learns three things, each from more than one place so a change on claude.ai rarely blinds it:
//   - which conversation is open: from the "create conversation" reply, the completion URL, or a read
//   - each turn as it happens: your prompt (from the completion request) and Claude's reply (from the
//     stream), so a chat can be saved even if claude.ai will not serve it again (incognito chats)
//   - usage limits from the stream
(() => {
	'use strict';
	const B = window.__zen;
	if (!B) return;

	// Matched loosely on purpose: any claude.ai request that names an organisation and a conversation id.
	const CONV = /^https:\/\/claude\.ai\/api\/(?:.*\/)?organizations\/([^/]+)\/(?:.*\/)?chat_conversations\/([^/?#]+)/i;
	const CREATE = /^https:\/\/claude\.ai\/api\/organizations\/([^/]+)\/chat_conversations\/?(\?|$)/;
	const meta = (url) => {
		const m = url.match(CONV);
		return m ? { orgId: m[1], conversationId: m[2] } : null;
	};

	const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

	function bodyOf(args) {
		try {
			const b = args[1]?.body;
			return typeof b === 'string' ? JSON.parse(b) : null;
		} catch {
			return null;
		}
	}

	/** The request body, also when it travels inside a Request object (read from a clone, never consumed). */
	async function bodyOfAsync(req) {
		const direct = bodyOf(req.args);
		if (direct) return direct;
		try {
			if (req.ctx.reqCopy) return JSON.parse(await req.ctx.reqCopy.text());
		} catch {
			/* not JSON */
		}
		return null;
	}

	/** Text of one streamed frame, across the shapes claude.ai has used. */
	function deltaText(json) {
		if (!json || typeof json !== 'object') return '';
		if (json.type === 'content_block_delta' && json.delta?.type === 'text_delta') return json.delta.text || '';
		if (typeof json.completion === 'string') return json.completion; // older shape
		return '';
	}

	/** A conversation id named anywhere in a frame or body. */
	function idIn(obj) {
		if (!obj || typeof obj !== 'object') return null;
		const v = obj.conversation_uuid || obj.conversationUuid || obj.conversation_id || obj.conversationId || obj.message?.conversation_uuid || obj.chat_conversation_uuid;
		return typeof v === 'string' && v ? v : null;
	}

	/** Your message, wherever this request carries it. */
	function promptIn(body) {
		if (!body || typeof body !== 'object') return '';
		if (typeof body.prompt === 'string') return body.prompt;
		if (typeof body.text === 'string') return body.text;
		const last = Array.isArray(body.messages) ? body.messages[body.messages.length - 1] : null;
		if (typeof last?.content === 'string') return last.content;
		if (Array.isArray(last?.content)) return last.content.map((c) => (typeof c?.text === 'string' ? c.text : '')).join('\n').trim();
		return '';
	}

	const orgOf = (url) => url.match(/\/organizations\/([^/?#]+)/)?.[1] || null;
	const isApi = (url) => /^https:\/\/claude\.ai\/api\//.test(url);

	B.onRequest((req) => {
		// Creating a conversation: the body says whether it is incognito.
		if (req.method === 'POST' && CREATE.test(req.url)) {
			const body = bodyOf(req.args);
			req.ctx.create = { orgId: req.url.match(CREATE)[1], temporary: !!(body?.is_temporary || body?.temporary) };
		}
		// Sending a message. Recognised by what it is, not by one exact address: a POST to claude.ai's API.
		// Whether it really was a message is settled when the reply turns out to be a stream (see below).
		if (req.method === 'POST' && isApi(req.url) && !req.ctx.create) {
			const body = bodyOf(req.args);
			// A body packed inside a Request object is consumed when it is sent: keep a copy to read later.
			if (!body && req.args[0] instanceof Request) {
				try {
					req.ctx.reqCopy = req.args[0].clone();
				} catch {
					/* already used */
				}
			}
			const m = meta(req.url);
			req.ctx.gen = { orgId: m?.orgId || orgOf(req.url), conversationId: m?.conversationId || idIn(body) || req.url.match(UUID)?.[0] || null };
			req.ctx.turn = {
				prompt: promptIn(body),
				files: [...(body?.attachments || []), ...(body?.files || [])].map((f) => f?.file_name || f?.name).filter((n) => typeof n === 'string'),
				reply: '',
				at: Date.now()
			};
			// The classic completion address is certainly a message: say so now, before the reply streams.
			if (/\/(retry_)?completion/.test(req.url)) {
				req.ctx.announced = true;
				B.post('cc:generation_start', req.ctx.gen);
			}
		}
	});

	B.onResponse(async (req, res) => {
		if (req.ctx.create && res.ok) {
			res
				.clone()
				.json()
				.then((data) => {
					if (typeof data?.uuid !== 'string') return;
					B.post('cc:generation_start', { orgId: req.ctx.create.orgId, conversationId: data.uuid, temporary: req.ctx.create.temporary || !!data.is_temporary });
				})
				.catch(() => {});
		}
		// Any read of a conversation (with or without ?tree=): if the reply looks like one, pass it on.
		if (req.method === 'GET' && req.url.includes('/chat_conversations/') && !/\/(completion|title|files|share)/.test(req.url)) {
			const m = meta(req.url);
			if (m && !res.ok) B.post('cc:conversation_missing', { ...m, status: res.status }); // deleted, never saved server-side, or not yours
			if (m && res.ok) {
				res
					.clone()
					.json()
					.then((data) => {
						if (data && typeof data === 'object' && Array.isArray(data.chat_messages)) B.post('cc:conversation', { ...m, data });
					})
					.catch(() => {});
			}
		}
		const type = res.headers.get('content-type') || '';
		// A reply that streams: server-sent events, newline-delimited JSON, or plain text answering a POST to the API.
		const streaming = /event-stream|ndjson|jsonl/.test(type) || (req.method === 'POST' && isApi(req.url) && /text\/plain/.test(type));
		if (streaming) {
			const copy = res.clone(); // now, before the page starts reading the reply
			const gen = req.ctx.gen || { orgId: orgOf(req.url), conversationId: meta(req.url)?.conversationId || null };
			const turn = req.ctx.turn || { prompt: '', files: [], reply: '', at: Date.now() };
			if (!turn.prompt) {
				const body = await bodyOfAsync(req);
				turn.prompt = promptIn(body);
				gen.conversationId ||= idIn(body);
			}
			if (!req.ctx.announced) B.post('cc:generation_start', gen);
			B.readStream(
				copy,
				(raw) => {
					try {
						const json = JSON.parse(raw);
						if (json?.type === 'message_limit' && json.message_limit) B.post('cc:message_limit', json.message_limit);
						turn.reply += deltaText(json);
						const id = idIn(json);
						if (id && !gen.conversationId) {
							gen.conversationId = id;
							B.post('cc:generation_start', gen); // the id arrived with the stream
						}
					} catch {
						/* ignore */
					}
				},
				() => {
					if (gen.conversationId && (turn.prompt || turn.reply)) B.post('cc:turn', { ...gen, ...turn });
					B.post('cc:generation_end', gen);
				}
			);
		}
	});

	B.handle('usage', async ({ orgId }) => {
		if (!orgId) throw new Error('Missing orgId');
		const res = await B.fetch(`https://claude.ai/api/organizations/${orgId}/usage`, { credentials: 'include' });
		return res.json();
	});

	B.handle('conversation', async ({ orgId, conversationId }) => {
		if (!orgId || !conversationId) throw new Error('Missing orgId/conversationId');
		const url = `https://claude.ai/api/organizations/${orgId}/chat_conversations/${conversationId}?tree=true&rendering_mode=messages&render_all_tools=true`;
		const res = await B.fetch(url, { credentials: 'include' });
		if (!res.ok) {
			B.post('cc:conversation_missing', { orgId, conversationId, status: res.status });
			throw new Error(`Claude returned ${res.status}`);
		}
		const data = await res.json();
		B.post('cc:conversation', { orgId, conversationId, data });
		return data;
	});
})();
