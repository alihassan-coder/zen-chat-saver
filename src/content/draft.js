(() => {
	'use strict';

	// Live token estimate for the message being typed (shown in the status pill, content/hud.js), so you
	// can see how big a prompt is before you send it. Read-only: it never touches the message box.
	const CC = (globalThis.Zen = globalThis.Zen || {});

	/** 12400 -> "12.4k" */
	const compact = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
	CC.compactNumber = compact;

	class DraftCounter {
		constructor() {
			this.enabled = true;
			this.rescue = true; // keep an unsent message so a crash or reload cannot lose it
			this.hadText = false;
			this.saveTimer = null;
			this.lastText = null;
			this.timer = null;
		}

		init() {
			document.addEventListener('input', () => this.schedule(), true);
			// Some editors change without an input event reaching the document (programmatic inserts).
			document.addEventListener('keyup', () => this.schedule(), true);
		}

		setEnabled(on) {
			this.enabled = on;
			this.lastText = null; // force a redraw
			if (!on) CC.hud.set('draft', null);
			this.refresh();
		}

		schedule() {
			clearTimeout(this.timer);
			this.timer = setTimeout(() => this.refresh(), 200);
		}

		/** The message box element, if one is on the page. */
		composer() {
			return CC.layer.composer();
		}

		/** Current draft text. */
		text() {
			const node = this.composer();
			if (!node) return '';
			return ('value' in node && typeof node.value === 'string' ? node.value : node.innerText || node.textContent || '').trim();
		}

		_composerText() {
			return this.text();
		}

		_rescue(text) {
			if (!this.rescue || CC.incognito?.isIncognito()) return; // never write incognito text to disk
			if (text.length >= 15) {
				this.hadText = true;
				clearTimeout(this.saveTimer);
				// Re-check when the timer fires: the page may have turned out to be incognito in the meantime.
				this.saveTimer = setTimeout(() => {
					if (this.rescue && !CC.incognito?.isIncognito()) CC.store.setDraft(text, CC.site.id).catch(() => {});
				}, 1500);
			} else if (!text && this.hadText) {
				// Emptied while the page was alive: it was sent or deleted on purpose.
				this.hadText = false;
				clearTimeout(this.saveTimer);
				CC.store.clearDraft().catch(() => {});
			}
		}

		refresh() {
			const text = this._composerText();
			if (text === this.lastText) return;
			this.lastText = text;
			this._rescue(text);
			if (!this.enabled || !text) {
				CC.hud.set('draft', null);
				return;
			}
			const tokens = CC.tokens?.countText?.(text) || 0;
			const words = text.split(/\s+/).filter(Boolean).length;
			const t = tokens.toLocaleString();
			CC.hud.set('draft', {
				order: 90,
				icon: 'keyboard',
				text: `Draft ${compact(tokens)} tokens`,
				title: `Your draft: ~${t} tokens, ${words.toLocaleString()} words, ${text.length.toLocaleString()} characters`,
				detail: { label: 'Your draft', value: `~${t} tokens · ${words.toLocaleString()} words` }
			});
		}
	}

	CC.draft = new DraftCounter();
})();
