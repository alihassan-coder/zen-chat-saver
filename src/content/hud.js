(() => {
	'use strict';

	// The status pill that rests on the top edge of the message box. Features add segments to it
	// ("this chat is 41% full", "session 62%", "cache 3:12", "draft 120 tokens"); the pill shows a compact
	// line and, on click, a breakdown with bars. It is positioned from measurements (content/layer.js),
	// so it follows the message box wherever the site moves it and never sits inside the site's markup.
	const CC = (globalThis.Zen = globalThis.Zen || {});
	const NS = 'http://www.w3.org/2000/svg';
	const RING_C = 2 * Math.PI * 4.5;

	const segments = new Map(); // key -> { order, ring, icon, text, tone, title, detail }
	let pill = null;
	let pop = null;
	let enabled = true;
	let open = false;
	let lastSig = '';
	let spotKey = '';
	let spotIndex = 0;

	function el(tag, className, text) {
		const n = document.createElement(tag);
		if (className) n.className = className;
		if (text != null) n.textContent = text;
		return n;
	}

	function ring(pct) {
		const svg = document.createElementNS(NS, 'svg');
		svg.setAttribute('viewBox', '0 0 12 12');
		svg.setAttribute('class', 'z-ring');
		svg.setAttribute('aria-hidden', 'true');
		const t = document.createElementNS(NS, 'circle');
		const f = document.createElementNS(NS, 'circle');
		for (const c of [t, f]) {
			c.setAttribute('cx', '6');
			c.setAttribute('cy', '6');
			c.setAttribute('r', '4.5');
		}
		t.setAttribute('class', 't');
		f.setAttribute('class', 'f');
		f.setAttribute('stroke-dasharray', String(RING_C));
		f.setAttribute('stroke-dashoffset', String(RING_C * (1 - Math.max(0, Math.min(100, pct)) / 100)));
		svg.append(t, f);
		return svg;
	}

	function bar(pct, tone, marker) {
		const track = el('div', 'z-track');
		const fill = el('div', 'z-fill');
		fill.style.transform = `scaleX(${Math.max(0.015, Math.min(1, pct / 100))})`;
		if (tone) fill.setAttribute('data-tone', tone);
		track.append(fill);
		if (typeof marker === 'number') {
			const m = el('div', 'z-marker');
			m.style.left = `${Math.max(0, Math.min(100, marker))}%`;
			m.title = 'Where you are in this time window';
			track.append(m);
		}
		return track;
	}

	/** The segment text with its numbers set apart (tabular figures) from the quieter units around them. */
	function segText(text) {
		const wrap = el('span', 'z-segText');
		String(text)
			.split(/(\d[\d.,:]*[%kKmM]?(?![a-zA-Z]))/)
			.forEach((part, i) => part && wrap.append(el('span', i % 2 ? 'z-num' : 'z-unit', part))); // odd parts are the numbers
		return wrap;
	}

	/** Segments in display order. The compact line shows those with text; the breakdown shows all with detail. */
	function sorted(all = false) {
		return [...segments.entries()].filter(([, s]) => all || s.text).sort((a, b) => a[1].order - b[1].order);
	}
	const openListeners = new Set();

	function render() {
		if (!pill) return;
		const list = sorted();
		const sig = JSON.stringify(list.map(([k, s]) => [k, s.text, s.tone, s.ring == null ? null : Math.round(s.ring), s.icon]));
		if (sig !== lastSig) {
			lastSig = sig;
			pill.replaceChildren(
				...list.map(([key, s]) => {
					const seg = el('span', 'z-seg');
					seg.dataset.seg = key;
					if (s.tone) seg.dataset.tone = s.tone;
					if (typeof s.ring === 'number') seg.append(ring(s.ring));
					else if (s.icon) seg.append(CC.icons.svg(s.icon, 12));
					seg.append(segText(s.text));
					if (/…$/.test(s.text)) seg.dataset.pending = ''; // still settling (e.g. the cache is being written)
					return seg;
				})
			);
			const label = list.map(([, s]) => s.title || s.text).join(', ');
			pill.setAttribute('aria-label', `Zen status: ${label}. Click for details.`);
			pill.title = list.map(([, s]) => s.title).filter(Boolean).join('\n');
			const alarming = list.some(([, s]) => s.tone === 'warn' || s.tone === 'danger');
			pill.toggleAttribute('data-quiet', !alarming);
		}
		if (open) renderPop();
		place(CC.layer.geometry); // show the change now; the next layout pass refines the position
		CC.layer.schedule();
	}

	function renderPop() {
		const rows = sorted(true).filter(([, s]) => s.detail);
		const sec = el('div', 'z-sec');
		for (const [, s] of rows) {
			const d = s.detail;
			const row = el('div', 'z-hudRow');
			const top = el('div', 'z-hudRowTop');
			top.append(el('b', null, d.label), el('span', null, d.value));
			row.append(top);
			if (typeof d.pct === 'number') row.append(bar(d.pct, d.tone, d.marker));
			if (d.note) row.append(el('div', 'z-hudNote', d.note));
			sec.append(row);
		}
		if (!rows.length) sec.append(el('div', 'z-hudNote', 'Nothing to show yet. Send a message and Zen fills this in.'));
		const foot = el('div', 'z-pFoot');
		const more = el('button', 'z-link', 'Open Zen');
		more.type = 'button';
		more.addEventListener('click', () => {
			close();
			CC.incognito?.panel?.open();
		});
		foot.append(el('span', 'z-hudNote', 'Estimates. Click the pill to close.'), more);
		pop.replaceChildren(sec, foot);
	}

	function place(g) {
		if (!pill) return;
		const show = enabled && !!g.card && sorted().length > 0;
		pill.classList.toggle('z-hidden', !show);
		if (!show) {
			if (open) close(true);
			return;
		}
		const w = pill.offsetWidth;
		const h = pill.offsetHeight || 26;
		// Prefer resting on the top edge of the message box, right-aligned. If something of the site is
		// there (a greeting, a button), try just under the box, then the left side; never cover content.
		const right = Math.max(8, Math.min(g.vw - w - 8, g.card.right - w - 10));
		const leftSide = Math.max(8, g.card.left + 10);
		const spots = [
			[right, g.card.top - h - 8],
			[right, g.card.bottom + 8],
			[leftSide, g.card.top - h - 8]
		].filter(([, y]) => y >= 8 && y + h <= g.vh - 8);
		const hit = (x, y) => CC.layer.busy({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });
		// Decide once per layout (box moved or resized, page changed, pill width changed), not on every
		// scroll: chat text scrolling under the pill must not make it jump around.
		const key = [Math.round(g.card.left), Math.round(g.card.top), Math.round(g.card.width), Math.round(g.card.height), Math.round(w / 20), location.pathname, g.vw, g.vh].join();
		if (key !== spotKey || spotIndex >= spots.length) {
			spotKey = key;
			spotIndex = spots.findIndex(([x, y]) => !hit(x, y));
		}
		// Nowhere free: sit on the box's top border like a tab, covering only its own padding.
		const [left, top] = spots[spotIndex] || [right, Math.max(8, g.card.top - h / 2)];
		pill.dataset.side = !spots[spotIndex] ? 'edge' : top > g.card.top ? 'below' : 'above';
		pill.style.left = `${Math.round(left)}px`;
		pill.style.top = `${Math.round(top)}px`;
		if (open) {
			const pw = pop.offsetWidth || 300;
			const ph = pop.offsetHeight;
			const pLeft = Math.max(8, Math.min(g.vw - pw - 8, left + w - pw));
			const above = top - ph - 8;
			pop.style.left = `${Math.round(pLeft)}px`;
			pop.style.top = `${Math.round(above >= 8 ? above : top + h + 8)}px`;
			pop.style.transformOrigin = above >= 8 ? 'bottom right' : 'top right';
		}
	}

	function toggle(e) {
		if (open) close();
		else {
			open = true;
			renderPop();
			pill.setAttribute('aria-expanded', 'true');
			CC.layer.enter(pop, { instant: e?.detail === 0 }); // keyboard (detail 0): no animation
			place(CC.layer.geometry);
			for (const fn of openListeners) fn();
		}
	}

	function close(instant = false) {
		if (!open) return;
		open = false;
		pill?.setAttribute('aria-expanded', 'false');
		CC.layer.leave(pop, { instant, ms: 150 });
	}

	CC.hud = {
		init() {
			pill = el('button', 'z-ui z-hud z-hidden');
			pill.type = 'button';
			pill.setAttribute('aria-expanded', 'false');
			pill.setAttribute('aria-haspopup', 'dialog');
			pill.addEventListener('click', toggle);
			pop = el('div', 'z-ui z-hudPop z-pop z-hidden');
			pop.setAttribute('role', 'dialog');
			pop.setAttribute('aria-label', 'Zen status details');
			CC.layer.mount(pill);
			CC.layer.mount(pop);
			CC.layer.onLayout(place);
			document.addEventListener('pointerdown', (e) => {
				if (open && !e.composedPath().some((n) => n === pill || n === pop)) close();
			});
			document.addEventListener('keydown', (e) => {
				if (open && e.key === 'Escape') close(true);
			});
			CC.layer.root.addEventListener('keydown', (e) => {
				if (open && e.key === 'Escape') {
					close(true);
					pill.focus();
				}
			});
		},
		/** Add, update or (with null) remove a segment. */
		set(key, seg) {
			if (!seg) segments.delete(key);
			else segments.set(key, { order: 50, ...seg });
			render();
		},
		get: (key) => segments.get(key) || null,
		setEnabled(on) {
			enabled = !!on;
			CC.layer.schedule();
		},
		/** Height the pill takes above the message box (0 when hidden), so others can stack above it. */
		reserved() {
			return pill && !pill.classList.contains('z-hidden') && pill.dataset.side !== 'below' ? (pill.offsetHeight || 26) + 8 : 0;
		},
		isOpen: () => open,
		onOpen: (fn) => openListeners.add(fn),
		close,
		/** Text of the compact line, for tests and screen readers. */
		text: () => sorted().map(([, s]) => s.text).join(' · ')
	};
})();
