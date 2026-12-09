(() => {
	'use strict';

	// One small message, shared by every feature. It floats just above the message box (or at the bottom of
	// the screen when there is none), so it never covers what you are typing. Timers pause while the tab is
	// hidden, so a message is never missed because you were looking elsewhere.
	const CC = (globalThis.Zen = globalThis.Zen || {});
	let node = null;
	let text = null;
	let timer = null;
	let remaining = 0;
	let startedAt = 0;

	function place(g = CC.layer.geometry) {
		if (!node || node.classList.contains('z-hidden')) return;
		const w = node.offsetWidth;
		const h = node.offsetHeight;
		const card = g.card;
		const cx = card ? card.left + card.width / 2 : g.vw / 2;
		const left = Math.round(Math.max(12, Math.min(g.vw - w - 12, cx - w / 2)));
		// Above the card, the status pill on it and any callouts stacked there; never off the top of the screen.
		let ceiling = card ? card.top - 8 - (CC.hud?.reserved() || 0) : g.vh - 16;
		const callout = CC.Callout?.top?.();
		if (callout !== null && callout !== undefined && callout < ceiling + 4) ceiling = callout;
		const top = Math.round(Math.max(12, ceiling - h - 8));
		node.style.transform = '';
		node.style.left = `${left}px`;
		node.style.top = `${top}px`;
	}

	function build() {
		node = document.createElement('div');
		node.className = 'z-ui z-toast z-hidden';
		node.setAttribute('role', 'status');
		node.setAttribute('aria-live', 'polite');
		const ico = CC.icons.enso(16);
		text = document.createElement('span');
		node.append(ico, text);
		// Hovering holds the message so it can be read in full.
		node.addEventListener('pointerenter', () => pause());
		node.addEventListener('pointerleave', () => resume());
		CC.layer.mount(node);
		CC.layer.onLayout(place);
		document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()));
	}

	function pause() {
		if (!timer) return;
		clearTimeout(timer);
		timer = null;
		remaining = Math.max(800, remaining - (Date.now() - startedAt));
	}
	function resume() {
		if (timer || !remaining || node.classList.contains('z-hidden')) return;
		startedAt = Date.now();
		timer = setTimeout(hide, remaining);
	}
	function hide() {
		timer = null;
		remaining = 0;
		CC.layer.leave(node, { ms: 170 });
	}

	CC.toast = (message, ms = 2800) => {
		if (!node) build();
		const wasShowing = !node.classList.contains('z-hidden') && node.getAttribute('data-state') !== 'leaving';
		text.textContent = message;
		CC.layer.enter(node, { instant: wasShowing }); // replacing a visible message just swaps the text
		place();
		clearTimeout(timer);
		remaining = ms;
		startedAt = Date.now();
		timer = document.hidden ? null : setTimeout(hide, ms);
	};

	/** The text currently shown (empty when hidden); used by tests and the panel. */
	CC.toast.current = () => (node && !node.classList.contains('z-hidden') ? text.textContent : '');
})();
