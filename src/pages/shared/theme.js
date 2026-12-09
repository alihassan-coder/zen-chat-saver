(() => {
	'use strict';

	/*
	 * Applies the Theme setting (auto | light | dark) to <html data-theme> on the extension pages.
	 * Loaded in <head> so the last known choice (cached in localStorage) is on the page before first paint;
	 * once the store is available it reads the real setting and follows every change live.
	 */
	const CC = (globalThis.Zen = globalThis.Zen || {});
	const root = document.documentElement;
	const CACHE = 'zen_theme';
	const norm = (t) => (t === 'light' || t === 'dark' ? t : 'auto');
	let current = null;

	function set(t) {
		if (t === 'auto') root.removeAttribute('data-theme');
		else root.setAttribute('data-theme', t);
	}

	/** Apply a theme. Live switches cross-fade (a view transition) instead of flashing from dark to light. */
	function apply(theme, { animate = false } = {}) {
		const t = norm(theme);
		try {
			localStorage.setItem(CACHE, t);
		} catch {
			/* storage can be unavailable */
		}
		if (t === current) return;
		const first = current === null;
		current = t;
		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (animate && !first && !calm && document.startViewTransition && !document.hidden) {
			let done = false;
			const run = () => {
				if (!done) set(t);
				done = true;
			};
			document.startViewTransition(run);
			setTimeout(run, 150); // a page that is not painting never runs the transition; switch anyway
		} else set(t);
	}

	try {
		apply(localStorage.getItem(CACHE));
	} catch {
		apply('auto');
	}

	function connect() {
		const store = CC.store;
		if (!store) return;
		const refresh = (animate) => store.getSettings().then((s) => apply(s.theme, { animate })).catch(() => {});
		refresh(false);
		store.onChange((changes) => {
			if (!changes || Object.keys(changes).some((k) => /settings/.test(k))) refresh(true);
		});
	}
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', connect);
	else connect();

	CC.theme = { apply: (t) => apply(t, { animate: true }), get: () => current };
})();
