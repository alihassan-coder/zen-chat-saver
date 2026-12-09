(() => {
	'use strict';

	// Content-script side of the page bridge. The page-world scripts (injected/core.js and the site's
	// bridge.js) are declared in the manifest as "world": "MAIN" scripts. Here we hand them one private
	// MessagePort; everything after that travels over the port. This keeps ordinary page code from tripping over our messages,
	// but it is not a security boundary: a hostile script already running in the page could watch the first handshake.
	const CC = (globalThis.Zen = globalThis.Zen || {});

	const makeRequestId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

	class BridgeClient {
		constructor() {
			this._pending = new Map();
			this._listeners = new Map();
			this.port = null;
			this.ready = null;
		}

		/** Connect to the page script. Resolves true once it answers, false if it never does. */
		connect({ attempts = 8, delayMs = 400 } = {}) {
			if (this.ready) return this.ready;
			const attempt0 = new Promise((resolve) => {
				let tries = 0;
				let timer = null;
				const attempt = () => {
					if (this.port || tries++ >= attempts) {
						resolve(!!this.port);
						return;
					}
					// A port can be transferred only once, so each retry opens a fresh channel.
					const channel = new MessageChannel();
					channel.port1.onmessage = (e) => {
						if (e.data?.type === 'cc:ready' && !this.port) {
							this.port = channel.port1;
							clearTimeout(timer);
							resolve(true);
						} else if (this.port === channel.port1) {
							this._onMessage(e.data);
						}
					};
					window.postMessage({ cc: 'Zen', type: 'cc:hello' }, '*', [channel.port2]);
					timer = setTimeout(attempt, delayMs);
				};
				attempt();
			});
			// A failed connect must not stick for the life of the tab: forget it so the next request tries again.
			this.ready = attempt0.then((ok) => {
				if (!ok) this.ready = null;
				return ok;
			});
			return this.ready;
		}

		_onMessage(msg) {
			if (!msg || typeof msg.type !== 'string') return;
			if (msg.type === 'cc:response') {
				const pending = this._pending.get(msg.requestId);
				if (!pending) return;
				this._pending.delete(msg.requestId);
				clearTimeout(pending.timeoutId);
				if (msg.ok) pending.resolve(msg.payload);
				else pending.reject(new Error(msg.error || 'Bridge request failed'));
				return;
			}
			this._emit(msg.type, msg.payload);
		}

		_emit(type, payload) {
			for (const fn of this._listeners.get(type) || []) {
				try {
					fn(payload);
				} catch (e) {
					console.error('[Zen] listener failed for', type, e); // one bad listener must not stop the rest
				}
			}
		}

		on(type, fn) {
			if (!this._listeners.has(type)) this._listeners.set(type, new Set());
			this._listeners.get(type).add(fn);
			return () => this._listeners.get(type)?.delete(fn);
		}

		async request(kind, payload, { timeoutMs = 10000 } = {}) {
			if (!(await this.connect())) throw new Error('Page bridge is not available');
			const requestId = makeRequestId();
			return new Promise((resolve, reject) => {
				const timeoutId = setTimeout(() => {
					this._pending.delete(requestId);
					reject(new Error(`Bridge request timed out (${kind})`));
				}, timeoutMs);
				this._pending.set(requestId, { resolve, reject, timeoutId });
				this.port.postMessage({ type: 'cc:request', requestId, kind, payload });
			});
		}
	}

	CC.bridge = new BridgeClient();
})();
