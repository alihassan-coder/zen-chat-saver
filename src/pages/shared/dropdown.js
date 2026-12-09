(() => {
	'use strict';

	/*
	 * Zen dropdown: progressively enhances every <select class="select"> into a glass pop-up button and listbox.
	 * The native select stays in the DOM and remains the source of truth:
	 *  - choosing an option sets select.value and dispatches a real, bubbling 'change' (and 'input') event;
	 *  - code that sets select.value / selectedIndex, fires 'change', or rewrites the options is mirrored back.
	 * Motion: opens from the trigger edge (scale .97 -> 1 + fade, 180ms ease-out), closes faster, and appears
	 * with no animation when opened from the keyboard. Styles live in src/core/theme.css (.dd-*).
	 */
	const CC = (globalThis.Zen = globalThis.Zen || {});
	const NS = 'http://www.w3.org/2000/svg';
	const VALUE = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
	const INDEX = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
	const EXIT_MS = 120;
	const GAP = 6; // px between trigger and listbox
	const EDGE = 8; // px kept clear of the viewport edge
	const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	let uid = 0;
	let openDD = null; // the one dropdown that is open

	function icon(paths, size = 14, width = 1.8) {
		const svg = document.createElementNS(NS, 'svg');
		for (const [k, v] of Object.entries({ viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(k, v);
		for (const d of paths) {
			const p = document.createElementNS(NS, 'path');
			p.setAttribute('d', d);
			svg.append(p);
		}
		return svg;
	}

	class Dropdown {
		constructor(select) {
			this.select = select;
			this.id = `zen-dd-${++uid}`;
			this.active = -1;
			this.typed = '';
			this.typedAt = 0;
			this.closeTimer = null;

			this.wrap = document.createElement('span');
			this.wrap.className = 'dd';
			this.btn = document.createElement('button');
			this.btn.type = 'button';
			this.btn.className = 'dd-btn';
			this.btn.setAttribute('role', 'combobox');
			this.btn.setAttribute('aria-haspopup', 'listbox');
			this.btn.setAttribute('aria-expanded', 'false');
			this.btn.setAttribute('aria-controls', `${this.id}-list`);
			const name = select.getAttribute('aria-label');
			if (name) this.btn.setAttribute('aria-label', name);
			if (select.title) this.btn.title = select.title;
			this.label = document.createElement('span');
			this.label.className = 'dd-label';
			const chev = document.createElement('span');
			chev.className = 'dd-chev';
			chev.append(icon(['M5 6.5 8 3.5l3 3', 'M5 9.5l3 3 3-3'], 14, 1.6)); // the pop-up button's up/down chevron
			this.btn.append(this.label, chev);
			this.wrap.append(this.btn);

			this.pop = document.createElement('div');
			this.pop.className = 'dd-pop';
			this.pop.id = `${this.id}-list`;
			this.pop.setAttribute('role', 'listbox');
			this.pop.tabIndex = -1;
			if (name) this.pop.setAttribute('aria-label', name);
			this.pop.hidden = true;

			// The wrapper goes before the select so a surrounding <label> activates the button, not the hidden select.
			select.before(this.wrap);
			select.classList.add('dd-native');
			select.tabIndex = -1;
			select.setAttribute('aria-hidden', 'true');
			document.body.append(this.pop);

			this.mirror();
			this.bind();
			this.sync();
		}

		/** Mirror programmatic writes (select.value = x, select.selectedIndex = n) into the button label. */
		mirror() {
			const dd = this;
			Object.defineProperty(this.select, 'value', {
				configurable: true,
				get() { return VALUE.get.call(this); },
				set(v) { VALUE.set.call(this, v); dd.sync(); }
			});
			Object.defineProperty(this.select, 'selectedIndex', {
				configurable: true,
				get() { return INDEX.get.call(this); },
				set(v) { INDEX.set.call(this, v); dd.sync(); }
			});
			this.select.addEventListener('change', () => this.sync());
			new MutationObserver(() => {
				this.sync();
				if (this.isOpen()) this.renderOptions();
			}).observe(this.select, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'label', 'selected'] });
		}

		options() {
			return [...this.select.options];
		}

		sync() {
			const opt = this.select.options[INDEX.get.call(this.select)];
			this.label.textContent = opt ? opt.textContent : '';
			this.btn.disabled = this.select.disabled;
			if (this.isOpen()) for (const n of this.pop.querySelectorAll('.dd-opt')) n.setAttribute('aria-selected', String(Number(n.dataset.index) === INDEX.get.call(this.select)));
		}

		isOpen() {
			return this.btn.getAttribute('aria-expanded') === 'true';
		}

		renderOptions() {
			const current = INDEX.get.call(this.select);
			const nodes = [];
			let lastGroup = null;
			this.options().forEach((o, i) => {
				const group = o.parentElement?.tagName === 'OPTGROUP' ? o.parentElement : null;
				if (group && group !== lastGroup) {
					const g = document.createElement('div');
					g.className = 'dd-group';
					g.setAttribute('role', 'presentation');
					g.textContent = group.label;
					nodes.push(g);
				}
				lastGroup = group;
				const n = document.createElement('div');
				n.className = 'dd-opt';
				n.id = `${this.id}-o${i}`;
				n.dataset.index = String(i);
				n.setAttribute('role', 'option');
				n.setAttribute('aria-selected', String(i === current));
				if (o.disabled) n.setAttribute('aria-disabled', 'true');
				const check = document.createElement('span');
				check.className = 'dd-check';
				check.append(icon(['M3.5 8.5 6.5 11.5 12.5 4.5'], 14, 2));
				const text = document.createElement('span');
				text.textContent = o.textContent;
				n.append(check, text);
				nodes.push(n);
			});
			this.pop.replaceChildren(...nodes);
			this.setActive(this.active >= 0 ? this.active : current, false);
		}

		optionNodes() {
			return [...this.pop.querySelectorAll('.dd-opt')];
		}

		setActive(i, scroll = true) {
			const nodes = this.optionNodes();
			if (!nodes.length) return;
			this.active = Math.max(0, Math.min(nodes.length - 1, i));
			for (const n of nodes) n.toggleAttribute('data-active', Number(n.dataset.index) === this.active);
			const node = nodes[this.active];
			this.pop.setAttribute('aria-activedescendant', node.id);
			if (scroll) node.scrollIntoView({ block: 'nearest' });
		}

		/** Next enabled option from `from` in direction `dir` (wraps never: lists end where they end). */
		step(from, dir) {
			const opts = this.options();
			for (let i = from + dir; i >= 0 && i < opts.length; i += dir) if (!opts[i].disabled) return i;
			return from;
		}

		edge(dir) {
			const opts = this.options();
			const order = dir > 0 ? opts.map((_, i) => opts.length - 1 - i) : opts.map((_, i) => i);
			return order.find((i) => !opts[i].disabled) ?? -1;
		}

		position() {
			const r = this.btn.getBoundingClientRect();
			const pop = this.pop;
			pop.style.minWidth = `${Math.max(184, Math.round(r.width))}px`;
			pop.style.maxHeight = '';
			const natural = pop.scrollHeight;
			const below = innerHeight - r.bottom - GAP - EDGE;
			const above = r.top - GAP - EDGE;
			const up = natural > below && above > below; // flip when it does not fit below and there is more room above
			const room = Math.max(120, up ? above : below);
			pop.style.maxHeight = `${Math.min(room, 360)}px`;
			const h = Math.min(natural, room, 360);
			const w = pop.offsetWidth;
			let left = r.left;
			const alignRight = left + w > innerWidth - EDGE;
			if (alignRight) left = Math.max(EDGE, r.right - w);
			const top = up ? r.top - GAP - h : r.bottom + GAP;
			pop.style.left = `${Math.round(left)}px`;
			pop.style.top = `${Math.round(top)}px`;
			pop.dataset.side = up ? 'top' : 'bottom';
			pop.style.setProperty('--dd-origin', `${up ? 'bottom' : 'top'} ${alignRight ? 'right' : 'left'}`);
			pop.style.setProperty('--dd-shift', up ? '4px' : '-4px');
		}

		open({ keyboard = false, index = null } = {}) {
			if (this.isOpen() || this.select.disabled) return;
			if (openDD && openDD !== this) openDD.close({ instant: true, restore: false });
			clearTimeout(this.closeTimer);
			openDD = this;
			this.active = -1;
			this.renderOptions();
			this.btn.setAttribute('aria-expanded', 'true');
			const pop = this.pop;
			pop.hidden = false;
			const instant = keyboard || reducedMotion();
			pop.toggleAttribute('data-instant', instant);
			pop.dataset.state = instant ? 'open' : 'enter';
			this.position();
			this.setActive(index ?? INDEX.get.call(this.select));
			if (!instant) {
				void pop.offsetWidth; // commit the starting frame so the transition runs
				pop.dataset.state = 'open';
			}
			pop.focus({ preventScroll: true });
		}

		close({ instant = false, restore = true } = {}) {
			if (!this.isOpen()) return;
			if (openDD === this) openDD = null;
			this.btn.setAttribute('aria-expanded', 'false');
			const pop = this.pop;
			pop.removeAttribute('aria-activedescendant');
			const done = () => {
				pop.hidden = true;
				pop.dataset.state = '';
			};
			if (instant || reducedMotion()) {
				pop.setAttribute('data-instant', '');
				done();
			} else {
				pop.removeAttribute('data-instant');
				pop.dataset.state = 'exit';
				this.closeTimer = setTimeout(done, EXIT_MS + 20);
			}
			if (restore) this.btn.focus({ preventScroll: true });
		}

		choose(i) {
			const opt = this.options()[i];
			if (!opt || opt.disabled) return;
			const changed = INDEX.get.call(this.select) !== i;
			INDEX.set.call(this.select, i);
			this.sync();
			if (changed) {
				this.select.dispatchEvent(new Event('input', { bubbles: true }));
				this.select.dispatchEvent(new Event('change', { bubbles: true }));
			}
		}

		typeahead(ch) {
			const now = Date.now();
			this.typed = now - this.typedAt > 600 ? ch : this.typed + ch;
			this.typedAt = now;
			const opts = this.options();
			const start = this.isOpen() ? this.active : INDEX.get.call(this.select);
			const query = this.typed.toLowerCase();
			const same = query.split('').every((c) => c === query[0]); // pressing one letter repeatedly cycles through its matches
			const needle = same ? query[0] : query;
			const from = same || query.length === 1 ? start + 1 : start;
			for (let k = 0; k < opts.length; k++) {
				const i = (from + k) % opts.length;
				if (!opts[i].disabled && opts[i].textContent.trim().toLowerCase().startsWith(needle)) return i;
			}
			return -1;
		}

		bind() {
			this.btn.addEventListener('click', () => {
				if (this.isOpen()) this.close();
				else this.open(); // pointer (or label) opens animate; Enter/Space/arrows are handled in keydown and open instantly
			});
			this.btn.addEventListener('keydown', (e) => {
				const k = e.key;
				if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(k)) {
					e.preventDefault();
					e.stopPropagation();
					this.open({ keyboard: true, index: k === 'ArrowUp' ? this.step(INDEX.get.call(this.select), -1) : null });
				} else if (k.length === 1 && /\S/.test(k) && !e.ctrlKey && !e.metaKey && !e.altKey) {
					e.preventDefault();
					e.stopPropagation();
					const i = this.typeahead(k);
					this.open({ keyboard: true, index: i >= 0 ? i : null });
				}
			});
			this.pop.addEventListener('keydown', (e) => {
				const k = e.key;
				e.stopPropagation(); // keys in the list belong to the list (not the page's single-key shortcuts)
				if (k === 'ArrowDown') this.setActive(this.step(this.active, 1));
				else if (k === 'ArrowUp') this.setActive(this.step(this.active, -1));
				else if (k === 'Home' || k === 'PageUp') this.setActive(this.edge(-1));
				else if (k === 'End' || k === 'PageDown') this.setActive(this.edge(1));
				else if (k === 'Enter' || k === ' ') {
					this.choose(this.active);
					this.close({ instant: true });
				} else if (k === 'Escape') this.close({ instant: true });
				else if (k === 'Tab') {
					this.close({ instant: true, restore: false });
					this.btn.focus({ preventScroll: true });
					return; // let Tab move on from the trigger
				} else if (k.length === 1 && /\S/.test(k) && !e.ctrlKey && !e.metaKey && !e.altKey) {
					const i = this.typeahead(k);
					if (i >= 0) this.setActive(i);
				} else return;
				e.preventDefault();
			});
			this.pop.addEventListener('pointermove', (e) => {
				const n = e.target.closest('.dd-opt');
				if (n && !n.hasAttribute('aria-disabled') && Number(n.dataset.index) !== this.active) this.setActive(Number(n.dataset.index), false);
			});
			this.pop.addEventListener('click', (e) => {
				e.stopPropagation();
				const n = e.target.closest('.dd-opt');
				if (!n || n.hasAttribute('aria-disabled')) return;
				this.choose(Number(n.dataset.index));
				this.close();
			});
			this.pop.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the list while clicking
		}
	}

	// one set of page-level listeners for whichever dropdown is open
	document.addEventListener('pointerdown', (e) => {
		if (!openDD) return;
		const t = e.target;
		if (openDD.pop.contains(t) || openDD.wrap.contains(t)) return;
		const label = t.closest?.('label');
		if (label && label.contains(openDD.wrap)) return; // the label's own click toggles it
		openDD.close({ restore: false });
	}, true);
	// the listbox follows its trigger when the page under it scrolls or the window changes size
	let raf = 0;
	const follow = (e) => {
		if (!openDD || (e?.target instanceof Node && openDD.pop.contains(e.target))) return;
		cancelAnimationFrame(raf);
		raf = requestAnimationFrame(() => openDD?.position());
	};
	document.addEventListener('scroll', follow, true);
	addEventListener('resize', follow);
	addEventListener('blur', () => openDD?.close({ instant: true, restore: false }));

	const all = new WeakMap();
	function enhance(root = document) {
		for (const s of root.querySelectorAll('select.select')) if (!all.has(s) && !s.multiple && s.size <= 1) all.set(s, new Dropdown(s));
	}
	CC.dropdown = { enhance, of: (select) => all.get(select) || null };

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => enhance());
	else enhance();
})();
