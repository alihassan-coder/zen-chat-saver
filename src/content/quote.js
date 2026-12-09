(() => {
	'use strict';

	// Select text anywhere on the page and a small "Quote" button appears; one click puts the selection
	// into your message as a quote. The selection is also remembered for a couple of minutes so the
	// Insert tab can offer it after you click away.
	const CC = (globalThis.Zen = globalThis.Zen || {});
	const KEEP_MS = 120000;

	class QuoteButton {
		constructor() {
			this.node = null;
			this.enabled = true;
			this.text = '';
			this.at = 0;
			this.timer = null;
		}

		init() {
			this.node = document.createElement('button');
			this.node.type = 'button';
			this.node.className = 'z-ui z-quote z-pop z-hidden';
			this.node.append(CC.icons.svg('quote', 14), document.createTextNode('Quote'));
			this.node.title = 'Put the selected text in your message as a quote';
			this.node.addEventListener('mousedown', (e) => e.preventDefault()); // keep the selection alive
			this.node.addEventListener('click', async () => {
				const text = this.text;
				this.hide();
				getSelection()?.removeAllRanges();
				if (text) await CC.insert.intoWithToast(CC.compose.quote(text), 'quote');
			});
			CC.layer.mount(this.node);
			document.addEventListener('selectionchange', () => {
				clearTimeout(this.timer);
				this.timer = setTimeout(() => this.update(), 200);
			});
			document.addEventListener('scroll', () => this.hide(), true);
		}

		setEnabled(on) {
			this.enabled = on;
			if (!on) this.hide();
		}

		/** The last selected text, if it was selected recently. */
		last() {
			return Date.now() - this.at < KEEP_MS ? this.text : '';
		}

		hide() {
			if (this.node) CC.layer.leave(this.node, { ms: 120 });
		}

		update() {
			const sel = getSelection();
			const text = sel && !sel.isCollapsed ? sel.toString().trim() : '';
			const anchor = sel?.anchorNode?.nodeType === 1 ? sel.anchorNode : sel?.anchorNode?.parentElement;
			const inOurUi = CC.layer.owns(anchor);
			const inBox = anchor && CC.layer.composer()?.contains(anchor);
			if (!this.enabled || text.length < 3 || !anchor || inOurUi || inBox) return this.hide();
			this.text = text.slice(0, 20000);
			this.at = Date.now();
			const rect = sel.getRangeAt(0).getBoundingClientRect();
			if (!rect.width && !rect.height) return this.hide();
			const wasHidden = this.node.classList.contains('z-hidden') || this.node.getAttribute('data-state') === 'leaving';
			this.node.classList.remove('z-hidden');
			const w = this.node.offsetWidth || 80;
			const left = Math.max(8, Math.min(innerWidth - w - 8, rect.right - w / 2));
			const top = rect.top > 44 ? rect.top - 38 : rect.bottom + 8;
			this.node.style.left = `${left}px`;
			this.node.style.top = `${top}px`;
			if (wasHidden) CC.layer.enter(this.node);
		}
	}

	CC.quote = new QuoteButton();
})();
