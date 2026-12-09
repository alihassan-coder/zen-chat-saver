(() => {
	'use strict';

	// One consistent icon set (24px grid, 1.7 stroke) used by the library, popup and the in-page panel.
	const CC = (globalThis.Zen = globalThis.Zen || {});
	const NS = 'http://www.w3.org/2000/svg';

	const PATHS = {
		search: ['M11 18a7 7 0 100-14 7 7 0 000 14z', 'M21 21l-4.3-4.3'],
		star: ['M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8L3.5 9.7l5.9-.9L12 3.5z'],
		'star-fill': ['M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8L3.5 9.7l5.9-.9L12 3.5z'],
		more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
		sliders: ['M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3', 'M1 14h6', 'M9 8h6', 'M17 16h6'],
		back: ['M15 18l-6-6 6-6'],
		close: ['M18 6L6 18', 'M6 6l12 12'],
		copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
		check: ['M20 6L9 17l-5-5'],
		arrow: ['M5 12h14', 'M13 6l6 6-6 6'],
		trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v5', 'M14 11v5'],
		download: ['M12 4v11', 'M7 10l5 5 5-5', 'M5 20h14'],
		list: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4.5 6h.01', 'M4.5 12h.01', 'M4.5 18h.01'],
		plus: ['M12 5v14', 'M5 12h14'],
		bolt: ['M13 3L5 13.5h6L10 21l8-10.5h-6L13 3z'],
		chat: ['M20 14.5a2 2 0 01-2 2H8l-4 4V6a2 2 0 012-2h12a2 2 0 012 2v8.5z'],
		code: ['M8 8l-4 4 4 4', 'M16 8l4 4-4 4', 'M13.5 5l-3 14'],
		print: ['M7 9V4h10v5', 'M7 17H5a1 1 0 01-1-1v-5a2 2 0 012-2h12a2 2 0 012 2v5a1 1 0 01-1 1h-2', 'M7 14h10v6H7z'],
		help: ['M12 21a9 9 0 100-18 9 9 0 000 18z', 'M9.6 9.4a2.5 2.5 0 014.9.6c0 1.6-2.5 2-2.5 3.6', 'M12 17h.01'],
		refresh: ['M20 11a8 8 0 10-2.3 6', 'M20 5v6h-6'],
		clock: ['M12 21a9 9 0 100-18 9 9 0 000 18z', 'M12 7v5l3 2'],
		lock: ['M6 11h12v9H6z', 'M8.5 11V8a3.5 3.5 0 017 0v3'],
		'eye-off': ['M3 3l18 18', 'M10.6 6.1A9.8 9.8 0 0112 6c5 0 8.5 4.5 9.5 6-.5.8-1.6 2.3-3.2 3.6', 'M6.6 6.6C4.6 8 3.2 10 2.5 12c1 1.5 4.5 6 9.5 6 1.6 0 3-.4 4.3-1.1', 'M9.9 9.9a3 3 0 004.2 4.2'],
		quote: ['M7 17c-1.7 0-3-1.3-3-3V11c0-2.8 1.6-4.6 4-5', 'M4 11h4v6H4z', 'M17 17c-1.7 0-3-1.3-3-3V11c0-2.8 1.6-4.6 4-5', 'M14 11h4v6h-4z'],
		history: ['M3.5 12a8.5 8.5 0 102.5-6', 'M3.5 4v4.5H8', 'M12 8v4.5l3 1.8'],
		shield: ['M12 3l7.5 3v5.5c0 4.5-3.2 8.2-7.5 9.5-4.3-1.3-7.5-5-7.5-9.5V6L12 3z'],
		keyboard: ['M3 7h18v10H3z', 'M7 10.5h.01', 'M11 10.5h.01', 'M15 10.5h.01', 'M8 14h8'],
		sparkle: ['M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8L12 4z'],
		gauge: ['M4.5 17a8.5 8.5 0 1115 0', 'M12 13l3.5-4'],
		save: ['M5 4h11l3 3v13H5z', 'M8 4v5h7V4', 'M8 20v-6h8v6']
	};

	/** Returns a fresh <svg> element. `star-fill` is filled; everything else is stroked. */
	function svg(name, size = 16) {
		const el = document.createElementNS(NS, 'svg');
		el.setAttribute('viewBox', '0 0 24 24');
		el.setAttribute('width', size);
		el.setAttribute('height', size);
		el.setAttribute('aria-hidden', 'true');
		el.setAttribute('focusable', 'false');
		el.setAttribute('fill', name === 'star-fill' ? 'currentColor' : 'none');
		el.setAttribute('stroke', 'currentColor');
		el.setAttribute('stroke-width', name === 'more' ? '2.6' : '1.7');
		el.setAttribute('stroke-linecap', 'round');
		el.setAttribute('stroke-linejoin', 'round');
		for (const d of PATHS[name] || []) {
			const p = document.createElementNS(NS, 'path');
			p.setAttribute('d', d);
			el.appendChild(p);
		}
		return el;
	}

	/** Fill every <span data-icon="name" data-size="16"> inside root. */
	function hydrate(root = document) {
		for (const n of root.querySelectorAll('[data-icon]')) {
			n.replaceChildren(svg(n.dataset.icon, Number(n.dataset.size) || 16));
		}
	}

	// The Zen mark: an open ring with one orange dot where it opens: the conversation you chose to keep.
	// The ring follows currentColor (so it suits any theme); the dot is always the accent orange.
	function enso(size = 22) {
		const el = document.createElementNS(NS, 'svg');
		el.setAttribute('viewBox', '0 0 24 24');
		el.setAttribute('width', size);
		el.setAttribute('height', size);
		el.setAttribute('aria-hidden', 'true');
		el.setAttribute('focusable', 'false');
		const ring = document.createElementNS(NS, 'path');
		ring.setAttribute('d', 'M18.73 10.07A7 7 0 1 1 13.93 5.27');
		ring.setAttribute('fill', 'none');
		ring.setAttribute('stroke', 'currentColor');
		ring.setAttribute('stroke-width', '2.4');
		ring.setAttribute('stroke-linecap', 'round');
		const dot = document.createElementNS(NS, 'circle');
		dot.setAttribute('cx', '16.95');
		dot.setAttribute('cy', '7.05');
		dot.setAttribute('r', '2.6');
		dot.setAttribute('class', 'zen-dot');
		dot.style.fill = 'var(--z-accent, var(--accent, #ff9f0a))';
		el.append(ring, dot);
		return el;
	}

	CC.icons = { svg, hydrate, enso };
})();
