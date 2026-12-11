// Page-world core, shared by every site. Runs in the page's own JS world from document_start
// (manifest "world": "MAIN"), so it wraps fetch before the site's code can cache the original.
// It talks to the content script over a MessagePort handed over once at startup, so ordinary page code
// cannot stumble into our messages. (A hostile script already running in the page could still watch that first
// handshake, so nothing here is a security boundary; the content script validates everything it receives.) A site script (sites/<site>/bridge.js)
// registers what it wants to observe or fetch through window.__zen.
(() => {
	'use strict';
	if (window.__zen) return;

	const MARK = 'Zen';
	const originalFetch = window.fetch;
	const before = [];
	const after = [];
	const handlers = {};

	let port = null;
	const backlog = []; // events seen before the content script connected

	function send(msg) {
		if (port) port.postMessage(msg);
		else if (backlog.length < 200) backlog.push(structuredClone(msg)); // snapshot: later mutations must not leak in
	}

	function post(type, payload) {
		send({ type, payload });
	}

	function toAbsoluteUrl(input) {
		try {
			if (typeof input === 'string') return new URL(input, location.href).href;
			if (input instanceof URL) return input.href;
			if (input instanceof Request) return input.url;
		} catch {
			/* fall through */
		}
		return '';
	}

	function methodOf(args) {
		const m = args[1]?.method || (args[0] instanceof Request ? args[0].method : 'GET');
		return String(m).toUpperCase();
	}

	// SPA navigation: tell the content script whenever the URL may have changed.
	for (const name of ['pushState', 'replaceState']) {
		const orig = history[name].bind(history);
		history[name] = function (...args) {
			const result = orig(...args);
			window.dispatchEvent(new CustomEvent('cc:urlchange'));
			return result;
		};
	}

	window.fetch = async (...args) => {
		const req = { url: toAbsoluteUrl(args[0]), method: methodOf(args), args, ctx: {} };
		for (const fn of before) {
			try {
				fn(req);
			} catch {
				/* never break the host page */
			}
		}
		const response = await originalFetch.apply(window, args);
		for (const fn of after) {
			try {
				fn(req, response);
			} catch {
				/* never break the host page */
			}
		}
		return response;
	};

	/** Read a cloned event-stream response line by line. `onDone` fires when the stream ends. */
	async function readStream(response, onData, onDone) {
		try {
			const reader = response.clone().body?.getReader?.();
			if (!reader) return;
			const decoder = new TextDecoder();
			let buffer = '';
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				buffer += decoder.decode(value, { stream: true });
				const lines = buffer.split(/\r\n|\r|\n/);
				buffer = lines.pop() || '';
				for (const line of lines) {
					// Server-sent events ("data: {...}") or newline-delimited JSON ("{...}"), whichever the site uses.
					const t = line.trim();
					const raw = t.startsWith('data:') ? t.slice(5).trim() : t.startsWith('{') ? t : '';
					if (raw) onData(raw);
				}
			}
		} catch {
			/* best effort */
		} finally {
			onDone?.();
		}
	}

	// The content script sends one 'hello' carrying a MessagePort; the first one wins.
	window.addEventListener('message', (event) => {
		const d = event.data;
		if (port || event.source !== window || !d || d.cc !== MARK || d.type !== 'cc:hello' || !event.ports?.[0]) return;
		port = event.ports[0];
		port.onmessage = async ({ data: req }) => {
			if (!req || req.type !== 'cc:request' || typeof handlers[req.kind] !== 'function') return;
			try {
				send({ type: 'cc:response', requestId: req.requestId, ok: true, payload: await handlers[req.kind](req.payload || {}) });
			} catch (e) {
				send({ type: 'cc:response', requestId: req.requestId, ok: false, error: e?.message || String(e) });
			}
		};
		port.postMessage({ type: 'cc:ready' });
		while (backlog.length) port.postMessage(backlog.shift());
	});

	window.__zen = {
		post,
		// The browser's fetch must be called on window; calling it as a method of this object throws "Illegal invocation".
		fetch: (...args) => originalFetch.apply(window, args),
		readStream,
		onRequest: (fn) => before.push(fn),
		onResponse: (fn) => after.push(fn),
		handle: (kind, fn) => (handlers[kind] = fn)
	};
})();
