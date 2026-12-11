(() => {
	'use strict';

	// "Is Zen connected here?" A short, plain check shown at the top of the Guide tab. When a site changes
	// and something stops working, this says which link broke: the private channel to the page, the
	// account id, the chat id, private-chat detection, the message box, or reading the chat back.
	// Nothing here is stored or sent anywhere; it lives in memory for this tab only.
	const CC = (globalThis.Zen = globalThis.Zen || {});
	const notes = {}; // key -> { value, at }

	function note(key, value) {
		notes[key] = { value: String(value), at: Date.now() };
	}

	function ago(at) {
		const s = Math.round((Date.now() - at) / 1000);
		return s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`;
	}

	function rows() {
		const inc = CC.incognito;
		const id = inc?.current?.conversationId || null;
		const seen = (key, good) => (notes[key] ? { ok: good(notes[key].value), text: `${notes[key].value}, ${ago(notes[key].at)}` } : null);
		return [
			['Private link to the page', CC.bridge?.port ? { ok: true, text: 'connected' } : { ok: false, text: 'not connected yet' }],
			['Account', !CC.site.org ? { ok: true, text: 'not needed on this site' } : CC.site.org() ? { ok: true, text: 'found' } : { ok: false, text: 'not found yet: send a message' }],
			['Message box', CC.layer?.composer() ? { ok: true, text: 'found' } : { ok: false, text: 'not found on this page' }],
			['This chat', id ? { ok: true, text: `id ${id.slice(0, 8)}…` } : { ok: null, text: 'none yet: send a message' }],
			['Private chat', inc?.isIncognito() ? { ok: true, text: 'yes' } : { ok: null, text: 'no (Save shows only in private chats)' }],
			['Last message seen', seen('send', () => true) || { ok: null, text: 'none yet' }],
			['Messages on screen', (() => {
				let n = 0;
				try {
					n = CC.site.scrapeChat?.()?.messages?.length || 0;
				} catch {
					/* layout not recognised */
				}
				return n ? { ok: true, text: `${n} readable` } : { ok: null, text: 'none recognised' };
			})()],
			['Reading the chat back', seen('fetch', (v) => v === 'ok') || { ok: null, text: 'not tried yet' }],
			['Turns kept in memory', id ? { ok: null, text: String(inc?._turns?.get(id)?.length || 0) } : null]
		].filter(([, v]) => v);
	}

	function render(body) {
		const sec = document.createElement('div');
		sec.className = 'z-sec z-diag';
		const label = document.createElement('div');
		label.className = 'z-label';
		label.textContent = 'Connection check';
		sec.append(label);
		for (const [name, v] of rows()) {
			const row = document.createElement('div');
			row.className = 'z-diagRow';
			row.dataset.ok = v.ok === true ? 'yes' : v.ok === false ? 'no' : 'na';
			const dot = document.createElement('span');
			dot.className = 'z-diagDot';
			const k = document.createElement('span');
			k.className = 'z-diagKey';
			k.textContent = name;
			const val = document.createElement('span');
			val.className = 'z-diagVal';
			val.textContent = v.text;
			row.append(dot, k, val);
			sec.append(row);
		}
		body.append(sec);
	}

	CC.diag = { note, render, rows, notes };
})();
