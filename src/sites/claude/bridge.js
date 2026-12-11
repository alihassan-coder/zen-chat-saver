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

	function bodyOf(args) {
		try {
			const b = args[1]?.body;
			return typeof b === 'string' ? JSON.parse(b) : null;
		} catch {
			return null;
		}
	}

	/** Text of one streamed frame, across the shapes claude.ai has used. */
	function deltaText(json) {
		if (!json || typeof json !== 'object') return '';
		if (json.type === 'content_block_delta' && json.delta?.type === 'text_delta') return json.delta.text || '';
		if (typeof json.completion === 'string') return json.completion; // older shape
		return '';
	}

	B.onRequest((req) => {
		// Creating a conversation: the body says whether it is incognito.
		if (req.method === 'POST' && CREATE.test(req.url)) {
			const body = bodyOf(req.args);
			req.ctx.create = { orgId: req.url.match(CREATE)[1], temporary: !!(body?.is_temporary || body?.temporary) };
		}
		// The completion URL carries the conversation id even while the page URL has none (incognito).
		if (req.method === 'POST' && /\/(retry_)?completion/.test(req.url)) {
			req.ctx.gen = meta(req.url) || {};
			const body = bodyOf(req.args);
			req.ctx.turn = {
				prompt: typeof body?.prompt === 'string' ? body.prompt : '',
				files: [...(body?.attachments || []), ...(body?.files || [])].map((f) => f?.file_name || f?.name).filter((n) => typeof n === 'string'),
				reply: '',
				at: Date.now()
			};
			B.post('cc:generation_start', req.ctx.gen);
		}
	});

	B.onResponse((req, res) => {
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
		if ((res.headers.get('content-type') || '').includes('event-stream')) {
			const turn = req.ctx.turn;
			B.readStream(
				res,
				(raw) => {
					try {
						const json = JSON.parse(raw);
						if (json?.type === 'message_limit' && json.message_limit) B.post('cc:message_limit', json.message_limit);
						if (turn) turn.reply += deltaText(json);
					} catch {
						/* ignore */
					}
				},
				() => {
					if (!req.ctx.gen) return;
					if (turn && req.ctx.gen.conversationId && (turn.prompt || turn.reply)) B.post('cc:turn', { ...req.ctx.gen, ...turn });
					B.post('cc:generation_end', req.ctx.gen);
				}
			);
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
