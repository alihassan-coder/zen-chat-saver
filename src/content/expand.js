(() => {
	'use strict';

	// Snippet codes. Type {{review}} in the message box (a code you made under Snippets) and Zen swaps it
	// for the saved text right away, so you can read it before you send. If a code is still there when you
	// press Enter, Zen fills it in first and waits for a second Enter. Nothing is ever sent for you.
	const CC = (globalThis.Zen = globalThis.Zen || {});
	const MAX_PER_PASS = 6; // a message with lots of codes; also stops a snippet that contains its own code from looping forever
	const RETRY_AFTER_MS = 5000; // do not hammer a box that refused an edit

	class Expander {
		constructor() {
			this.snippets = new Map(); // code -> snippet
			this.timer = null;
			this.busy = false;
			this.failedAt = new Map(); // code -> time of the last refusal
			this.enabled = true;
		}

		async init() {
			await this.refresh();
			CC.store.onChange((changes) => {
				if (changes && 'cc_snippets' in changes) this.refresh();
			});
			document.addEventListener('input', (e) => this._onInput(e), true);
			document.addEventListener('keydown', (e) => this._onKey(e), true);
		}

		setEnabled(on) {
			this.enabled = on;
		}

		async refresh() {
			try {
				this.snippets = new Map((await CC.store.getSnippets()).map((s) => [s.code, s]));
			} catch {
				/* keep the old list */
			}
		}

		_boxFor(target) {
			const box = CC.layer.composer();
			return box && target instanceof Node && (box === target || box.contains(target)) ? box : null;
		}

		/** First saved code written as {{code}} inside one text node of the box: { node, start, end, snippet }. */
		_find(box) {
			const codes = new Set(this.snippets.keys());
			if (typeof box.value === 'string') {
				// A plain <textarea> (ChatGPT's newer message box): codes live in its value, not in text nodes.
				const hit = CC.compose.findCode(box.value, codes);
				if (hit && Date.now() - (this.failedAt.get(hit.code) || 0) > RETRY_AFTER_MS) return { field: true, start: hit.start, end: hit.end, snippet: this.snippets.get(hit.code) };
				return null;
			}
			const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
			while (walker.nextNode()) {
				const hit = CC.compose.findCode(walker.currentNode.nodeValue, codes);
				if (hit && Date.now() - (this.failedAt.get(hit.code) || 0) > RETRY_AFTER_MS) {
					return { node: walker.currentNode, start: hit.start, end: hit.end, snippet: this.snippets.get(hit.code) };
				}
			}
			return null;
		}

		_onInput(e) {
			if (!this.enabled || this.busy || !this.snippets.size || !this._boxFor(e.target)) return;
			clearTimeout(this.timer);
			// a moment after typing stops, so the editor has finished its own update first
			this.timer = setTimeout(() => this.expandAll(), 60);
		}

		_onKey(e) {
			if (!this.enabled || e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
			const box = this._boxFor(e.target);
			if (!box || !this._find(box)) return;
			// A code is still in the message: stop this Enter from sending, fill it in, and let the user read it first.
			e.preventDefault();
			e.stopImmediatePropagation();
			this.expandAll().then((n) => n && CC.toast('Your snippet was filled in. Read it, then press Enter to send.'));
		}

		/** Replace every known {{code}} in the message box. Returns how many were replaced. */
		async expandAll() {
			const box = CC.layer.composer();
			if (!box || this.busy) return 0;
			this.busy = true;
			let done = 0;
			try {
				while (done < MAX_PER_PASS) {
					const hit = this._find(box);
					if (!hit) break;
					if (hit.field) {
						if (!(await CC.insert.replaceInField(box, hit.start, hit.end, CC.compose.expandSnippet(hit.snippet.body)))) {
							this.failedAt.set(hit.snippet.code, Date.now());
							CC.toast(`Could not fill in {{${hit.snippet.code}}} here. Use the Insert tab in the Zen panel instead.`, 6000);
							break;
						}
						done++;
						continue;
					}
					const range = document.createRange();
					range.setStart(hit.node, hit.start);
					range.setEnd(hit.node, hit.end);
					const old = hit.node.nodeValue.slice(hit.start, hit.end).replace(/\s+/g, ' ');
					const ok = await CC.insert.replaceRange(box, range, CC.compose.expandSnippet(hit.snippet.body), old);
					if (!ok) {
						this.failedAt.set(hit.snippet.code, Date.now());
						CC.toast(`Could not fill in {{${hit.snippet.code}}} here. Use the Insert tab in the Zen panel instead.`, 6000);
						break;
					}
					done++;
				}
			} finally {
				this.busy = false;
			}
			return done;
		}
	}

	CC.expand = new Expander();
})();
