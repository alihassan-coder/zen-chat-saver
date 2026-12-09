(() => {
	'use strict';

	const { store } = globalThis.Zen;
	const MAX_SHOWN = 4;

	const els = {
		list: document.getElementById('pp-list'),
		empty: document.getElementById('pp-empty'),
		count: document.getElementById('pp-count'),
		open: document.getElementById('pp-open'),
		snippets: document.getElementById('pp-snippets'),
		settings: document.getElementById('pp-settings')
	};
	const toggles = document.querySelectorAll('input[data-setting]');

	function open(id, view) {
		store.openLibrary(id, view);
		window.close();
	}

	async function render() {
		const locked = !(await Zen.lock.isOpen());
		const index = locked ? [] : await store.getIndex().catch(() => []);
		els.empty.querySelector('b').textContent = locked ? 'Locked' : 'Nothing saved yet';
		els.empty.querySelector('span').textContent = locked ? 'Open the library and enter your passcode to see your chats.' : 'Open an incognito Claude chat or a temporary ChatGPT chat and press Save chat.';
		els.count.textContent = index.length ? `${index.length} saved` : '';
		els.empty.classList.toggle('hidden', index.length > 0 && !locked);
		els.list.classList.toggle('hidden', index.length === 0);
		els.list.replaceChildren();

		for (const c of index.slice(0, MAX_SHOWN)) {
			const li = document.createElement('li');
			const btn = document.createElement('button');
			btn.type = 'button';
			btn.className = 'pp-item';
			const row = document.createElement('div');
			row.className = 'pp-row1';
			const title = document.createElement('span');
			title.className = 'pp-title';
			title.textContent = c.title;
			row.append(title);
			if (c.starred) {
				const star = document.createElement('span');
				star.className = 'pp-star';
				star.append(Zen.icons.svg('star-fill', 12));
				row.append(star);
			}
			const time = document.createElement('span');
			time.className = 'pp-time';
			time.textContent = store.formatAgo(c.updatedAt).replace(' ago', '');
			row.append(time);
			const sub = document.createElement('div');
			sub.className = 'pp-sub';
			sub.textContent = `${c.count} messages`;
			btn.append(row, sub);
			btn.addEventListener('click', () => open(c.id));
			li.appendChild(btn);
			els.list.appendChild(li);
		}
	}

	els.open.addEventListener('click', () => open(null));
	els.snippets.addEventListener('click', () => open(null, 'snippets'));
	els.settings.addEventListener('click', () => open(null, 'settings'));
	for (const t of toggles) {
		t.addEventListener('change', () => store.setSettings({ [t.dataset.setting]: t.checked }));
	}

	async function syncToggles() {
		const settings = await store.getSettings();
		for (const t of toggles) t.checked = !!settings[t.dataset.setting];
		document.body.classList.toggle('pp-blur', !!settings.blurPrivate);
	}

	store.onChange(() => {
		render();
		syncToggles();
	});
	Zen.icons.hydrate();
	syncToggles();
	render();
})();
