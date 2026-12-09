(() => {
	'use strict';

	// Zen's own layer on top of the site. Everything Zen draws on the page lives here, inside one
	// shadow root, so:
	//   - the site's CSS (resets, utility classes, `button {}` rules) can never restyle Zen, and Zen's
	//     CSS can never leak into the site;
	//   - Zen never inserts nodes into the site's own layout, so a redesign of the site cannot leave Zen
	//     stranded inside a moved toolbar or overlapping a new input field.
	// Placement is measured, not hard-coded: the layer finds the message box by what it is (the largest
	// visible editable area near the bottom of the screen), finds the visual card around it, and tells
	// every Zen element where the card is on each animation frame that something moved.
	const CC = (globalThis.Zen = globalThis.Zen || {});
	if (CC.layer) return;

	const HOST_TAG = 'zen-root';
	const listeners = new Set();
	let host = null;
	let root = null;
	let frame = 0;
	let cardEl = null;
	let composerEl = null;
	let resizeObs = null;
	let geometry = { card: null, composer: null, vw: innerWidth, vh: innerHeight, theme: 'light' };

	// ---------- host + shadow root ----------
	function ensureHost() {
		if (host?.isConnected) return root;
		if (!host) {
			host = document.createElement(HOST_TAG);
			// Inline !important beats any site rule, including `* { ... !important }` resets.
			host.style.cssText = 'all: initial !important; position: fixed !important; inset: 0 !important; z-index: 2147483600 !important; pointer-events: none !important; display: block !important; contain: layout style !important;';
			host.setAttribute('data-zen', '');
			root = host.attachShadow({ mode: 'open' });
			const style = document.createElement('style');
			style.textContent = CC.css || '';
			root.append(style);
			// Keys typed inside Zen (search boxes, the save dialog) belong to Zen. Some sites focus their own
			// message box on any keypress; stopping here keeps them from stealing what you type.
			for (const type of ['keydown', 'keyup', 'keypress', 'input', 'beforeinput', 'paste', 'copy', 'cut']) {
				root.addEventListener(type, (e) => {
					const t = e.composedPath()[0];
					if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) e.stopPropagation();
				});
			}
		}
		// Outside <body>: SPA frameworks re-render body, never the document element itself.
		document.documentElement.append(host);
		return root;
	}

	/** Put a node into Zen's layer. */
	function mount(node) {
		ensureHost().append(node);
		return node;
	}

	/** Is this event (or node) inside Zen's own UI? Works through the shadow boundary. */
	function owns(target) {
		if (!target || !host) return false;
		if (target instanceof Event) return target.composedPath().includes(host);
		return target === host || host.contains(target) || root.contains(target);
	}

	// ---------- finding the message box ----------
	const visible = (el) => {
		if (!el?.isConnected) return null;
		const r = el.getBoundingClientRect();
		if (r.width < 120 || r.height < 14 || r.bottom < 0 || r.top > innerHeight) return null;
		const cs = getComputedStyle(el);
		if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return null;
		return r;
	};

	/** The most likely message box when the site's own selectors no longer match. */
	function guessComposer() {
		let best = null;
		let bestScore = -Infinity;
		for (const el of document.querySelectorAll('textarea, [contenteditable="true"], [contenteditable=""], [role="textbox"]')) {
			if (owns(el) || el.closest('[aria-hidden="true"], [inert], dialog:not([open])')) continue;
			if (el.disabled || el.readOnly) continue;
			if (el.parentElement?.closest('[contenteditable="true"]')) continue; // the editor, not a node inside it
			const r = visible(el);
			if (!r) continue;
			// Wide, low on the screen, and focused wins.
			const score = r.width + (r.bottom / innerHeight) * 400 + (el === document.activeElement ? 300 : 0) - (r.height > innerHeight * 0.6 ? 800 : 0);
			if (score > bestScore) {
				bestScore = score;
				best = el;
			}
		}
		return best;
	}

	function hasEdge(el, cs) {
		const border = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs[`border${s}Width`]) > 0 && !/rgba\(.*,\s*0\)|transparent/.test(cs[`border${s}Color`]));
		const shadow = cs.boxShadow && cs.boxShadow !== 'none';
		const bg = cs.backgroundColor && !/rgba\(.*,\s*0\)|transparent/.test(cs.backgroundColor) && cs.backgroundColor !== pageBg();
		return border || shadow || bg;
	}

	let pageBgCache = { at: 0, value: '' };
	function pageBg() {
		if (Date.now() - pageBgCache.at < 2000) return pageBgCache.value;
		let value = '';
		for (const el of [document.body, document.documentElement]) {
			const c = el && getComputedStyle(el).backgroundColor;
			if (c && !/rgba\(.*,\s*0\)|transparent/.test(c)) {
				value = c;
				break;
			}
		}
		pageBgCache = { at: Date.now(), value };
		return value;
	}

	/** The visible card that frames the message box (its border / shadow / fill), or the box itself. */
	function findCard(box) {
		const boxRect = box.getBoundingClientRect();
		let el = box.parentElement;
		for (let depth = 0; el && el !== document.body && depth < 10; depth++, el = el.parentElement) {
			const r = el.getBoundingClientRect();
			if (r.width > innerWidth * 0.98 || r.height > innerHeight * 0.75) break; // climbed into the page layout
			if (r.height < boxRect.height + 8 && r.width < boxRect.width + 8) continue; // a tight wrapper, not the card
			const cs = getComputedStyle(el);
			if (parseFloat(cs.borderTopLeftRadius) >= 8 && hasEdge(el, cs)) return el;
		}
		const form = box.closest('form, fieldset');
		const fr = form && visible(form);
		if (fr && fr.width <= innerWidth * 0.98 && fr.height <= innerHeight * 0.75) return form;
		return box;
	}

	function composer() {
		const own = CC.site?.composer?.();
		if (own && visible(own)) return own;
		return guessComposer();
	}

	// ---------- theme ----------
	function luminance(color) {
		const m = String(color).match(/\d+(\.\d+)?/g);
		if (!m || m.length < 3) return 1;
		const [r, g, b] = m.slice(0, 3).map(Number);
		return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
	}

	/** The first painted background behind an element: what Zen's floating pieces near it sit on. */
	function backdropOf(el) {
		for (let n = el?.parentElement; n; n = n.parentElement) {
			const c = getComputedStyle(n).backgroundColor;
			if (c && !/rgba\(.*,\s*0\)|transparent/.test(c)) return c;
		}
		return '';
	}

	/**
	 * Light or dark, judged from what the site actually paints behind the message box (falling back to the
	 * page), so any theme on any site, including dark panels on a light page, just works.
	 */
	function detectTheme() {
		const bg = (cardEl && backdropOf(cardEl)) || pageBg();
		if (bg) return luminance(bg) < 0.45 ? 'dark' : 'light';
		const root = document.documentElement;
		if (root.classList.contains('dark') || root.dataset.mode === 'dark' || root.dataset.theme === 'dark') return 'dark';
		return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
	}

	// ---------- layout loop ----------
	function measure() {
		if (frame) cancelAnimationFrame(frame);
		frame = 0;
		clearTimeout(fallback);
		const box = composer();
		if (box !== composerEl) {
			composerEl = box;
			cardEl = box ? findCard(box) : null;
			resizeObs?.disconnect();
			if (cardEl && 'ResizeObserver' in window) {
				resizeObs = new ResizeObserver(schedule);
				resizeObs.observe(cardEl);
			}
		} else if (cardEl && !cardEl.isConnected) {
			cardEl = box ? findCard(box) : null;
		}
		const cardRect = cardEl && visible(cardEl);
		const theme = detectTheme();
		// Speak in the site's own type: Zen's small UI uses the font the message box uses.
		const font = (composerEl && getComputedStyle(composerEl).fontFamily) || (document.body && getComputedStyle(document.body).fontFamily) || '';
		if (host && font && host.style.getPropertyValue('--z-site-font') !== font) host.style.setProperty('--z-site-font', font);
		// The colour around the message box, so text resting on its edge can mask the border like a legend.
		const around = (cardEl && backdropOf(cardEl)) || pageBg();
		if (host && around && host.style.getPropertyValue('--z-backdrop') !== around) host.style.setProperty('--z-backdrop', around);
		if (host && host.getAttribute('data-theme') !== theme) host.setAttribute('data-theme', theme);
		geometry = {
			card: cardRect ? { top: cardRect.top, left: cardRect.left, right: cardRect.right, bottom: cardRect.bottom, width: cardRect.width, height: cardRect.height } : null,
			composer: composerEl,
			vw: document.documentElement.clientWidth || innerWidth,
			vh: innerHeight,
			theme
		};
		for (const fn of listeners) {
			try {
				fn(geometry);
			} catch (e) {
				console.error('[Zen] layout listener failed', e);
			}
		}
	}

	// Next animation frame, with a timer as a fallback: frames can stall (busy page, headless), and the
	// UI must never wait on one to appear. In a background tab both are throttled, which is fine.
	let fallback = 0;
	function schedule() {
		if (frame) return;
		frame = requestAnimationFrame(measure);
		fallback = setTimeout(measure, 120);
	}

	/** Called with the latest geometry whenever the page moves; returns an unsubscribe function. */
	function onLayout(fn) {
		listeners.add(fn);
		fn(geometry);
		schedule();
		return () => listeners.delete(fn);
	}

	/**
	 * Is the point covered by something of the site's you would want to click (a button, link, field)?
	 * Used to slide Zen's button away from the site's own corner buttons.
	 */
	function siteControlAt(x, y) {
		if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
		for (const el of document.elementsFromPoint(x, y)) {
			if (el === host || el === document.documentElement || el === document.body) continue;
			if (el.closest('button, a[href], input, select, textarea, [role="button"], [contenteditable="true"]')) return true;
		}
		return false;
	}

	/**
	 * Is there site content (text or a control) under this rectangle? Zen's floating pieces use it to pick
	 * a spot that covers nothing: sampled at a few points, ignoring Zen itself and plain layout boxes.
	 */
	function busy(rect) {
		const ys = [rect.top + 4, rect.top + rect.height / 2, rect.bottom - 4];
		const xs = [rect.left + 6, rect.left + rect.width / 2, rect.right - 6];
		for (const y of ys) {
			for (const x of xs) {
				if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return true;
				for (const el of document.elementsFromPoint(x, y)) {
					if (el === host || el === document.documentElement || el === document.body) continue;
					if (el.closest('button, a[href], input, select, textarea, [role="button"], [contenteditable="true"], img, svg, video, canvas')) return true;
					const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
					if (own) {
						// Only the text's own box counts, not the whole block it sits in.
						const range = document.createRange();
						range.selectNodeContents(el);
						for (const r of range.getClientRects()) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
					}
					break; // the topmost non-text box decides
				}
			}
		}
		return false;
	}

	function start() {
		ensureHost();
		addEventListener('resize', schedule, { passive: true });
		addEventListener('scroll', schedule, { passive: true, capture: true });
		document.addEventListener('focusin', schedule, true);
		let debounce = 0;
		new MutationObserver(() => {
			// The site re-rendering may have removed our host (rare) or moved the message box.
			if (!host.isConnected) ensureHost();
			if (debounce) return;
			debounce = setTimeout(() => {
				debounce = 0;
				schedule();
			}, 120);
		}).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'data-mode', 'data-theme'] });
		matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', schedule);
		setInterval(schedule, 1000); // a safety net for anything the observers miss
		schedule();
	}

	// ---------- motion ----------
	// One enter / leave pattern for every popover: render in the "from" state, then drop it on the next
	// frame so the CSS transition runs; leaving flips to "leaving" and hides once the (faster) exit ends.
	// Transitions, not keyframes, so a quick open-close-open retargets smoothly instead of restarting.
	const leaveTimers = new WeakMap();
	function enter(el, { instant = false } = {}) {
		clearTimeout(leaveTimers.get(el));
		el.classList.remove('z-hidden');
		if (instant || reducedMotion()) {
			el.removeAttribute('data-state');
			return;
		}
		if (el.getAttribute('data-state') === 'leaving') {
			el.removeAttribute('data-state'); // interrupted exit: turn around from where it is
			return;
		}
		el.setAttribute('data-state', 'from');
		el.getBoundingClientRect(); // commit the starting style
		requestAnimationFrame(() => {
			if (el.getAttribute('data-state') === 'from') el.removeAttribute('data-state');
		});
	}
	function leave(el, { instant = false, ms = 160 } = {}) {
		if (el.classList.contains('z-hidden')) return;
		clearTimeout(leaveTimers.get(el));
		if (instant || reducedMotion()) {
			el.removeAttribute('data-state');
			el.classList.add('z-hidden');
			return;
		}
		el.setAttribute('data-state', 'leaving');
		leaveTimers.set(
			el,
			setTimeout(() => {
				el.classList.add('z-hidden');
				el.removeAttribute('data-state');
			}, ms)
		);
	}
	const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	CC.layer = {
		enter,
		leave,
		mount,
		owns,
		start,
		onLayout,
		schedule,
		composer,
		siteControlAt,
		busy,
		get root() {
			return ensureHost();
		},
		get host() {
			return host;
		},
		get geometry() {
			return geometry;
		},
		/** True when the user asked the OS for less motion. */
		reducedMotion
	};
})();
