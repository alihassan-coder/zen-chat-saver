// Page-world part of the ChatGPT site. It watches chatgpt.com's own requests and, on demand,
// re-reads one conversation with the same credentials the page itself uses.
// The backend is undocumented, so every parser here is defensive and fails quietly.
(() => {
	'use strict';
	const B = window.__zen;
	if (!B) return;

	const SEND = /\/backend-api\/(?:f\/)?conversation$/; // POST: send a message (SSE reply)
	const READ = /\/backend-api\/conversation\/([0-9a-f-]{8,})$/i; // GET: whole conversation
	// Headers the page itself sends to its backend (Authorization, device id, account id...). Re-reading a
	// conversation with the same set looks like the page's own request and avoids 403s from missing ones.
	let pageHeaders = null;

	function captureHeaders(args) {
		try {
			const h = args[1]?.headers || (args[0] instanceof Request ? args[0].headers : null);
			if (!h) return;
			const entries = h instanceof Headers ? [...h.entries()] : Array.isArray(h) ? h : Object.entries(h);
			const kept = {};
			for (const [k, v] of entries) {
				if (!/^(content-type|content-length|accept-encoding|accept)$/i.test(k)) kept[k] = String(v);
			}
			if (Object.keys(kept).some((k) => k.toLowerCase() === 'authorization')) pageHeaders = kept;
		} catch {
			/* headers are best effort */
		}
	}

	function bodyOf(args) {
		try {
			const b = args[1]?.body;
			return typeof b === 'string' ? JSON.parse(b) : null;
		} catch {
			return null;
		}
	}

	// A conversation id can sit at different depths depending on the frame type.
	function idIn(frame) {
		if (!frame || typeof frame !== 'object') return null;
		return frame.conversation_id || frame.v?.conversation_id || frame.v?.message?.conversation_id || null;
	}

	B.onRequest((req) => {
		if (req.url.includes('/backend-api/')) captureHeaders(req.args);
		if (req.method !== 'POST' || !SEND.test(req.url.split('?')[0])) return;
		const body = bodyOf(req.args);
		req.ctx.gen = {
			conversationId: body?.conversation_id || null,
			temporary: !!(body?.history_and_training_disabled || body?.temporary || body?.is_temporary)
		};
		B.post('cc:generation_start', req.ctx.gen);
	});

	B.onResponse((req, res) => {
		const gen = req.ctx.gen;
		if (gen && (res.headers.get('content-type') || '').includes('event-stream')) {
			B.readStream(
				res,
				(raw) => {
					if (gen.conversationId || raw === '[DONE]') return;
					try {
						const id = idIn(JSON.parse(raw));
						if (id) {
							gen.conversationId = id;
							B.post('cc:generation_start', gen);
						}
					} catch {
						/* not every frame is JSON */
					}
				},
				() => B.post('cc:generation_end', gen)
			);
		}
		const m = req.method === 'GET' && req.url.split('?')[0].match(READ);
		if (m && !res.ok) B.post('cc:conversation_missing', { conversationId: m[1], status: res.status });
		if (m && res.ok) {
			res
				.clone()
				.json()
				.then((data) => B.post('cc:conversation', { conversationId: m[1], data }))
				.catch(() => {});
		}
	});

	async function headers() {
		if (pageHeaders) return pageHeaders;
		const res = await B.fetch('/api/auth/session', { credentials: 'include' });
		const t = (await res.json())?.accessToken;
		if (!t) throw new Error('Not signed in');
		return (pageHeaders = { Authorization: `Bearer ${t}` });
	}

	B.handle('conversation', async ({ conversationId }) => {
		if (!conversationId) throw new Error('Missing conversationId');
		const res = await B.fetch(`/backend-api/conversation/${conversationId}`, {
			credentials: 'include',
			headers: await headers()
		});
		if (!res.ok) {
			B.post('cc:conversation_missing', { conversationId, status: res.status });
			throw new Error(`ChatGPT returned ${res.status}`);
		}
		const data = await res.json();
		B.post('cc:conversation', { conversationId, data });
		return data;
	});
})();
