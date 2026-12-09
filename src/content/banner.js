(() => {
	'use strict';

	// Callouts: a short message with one action, floating just above the message box (and above the status
	// pill), stacked if there are several. Used by the shared-account warning below and by content/resume.js.
	//
	// The shared-account warning: on a new, non-private chat, say that it will show up in everyone's history
	// and offer a one-click switch to the site's private mode. It only navigates the user's own tab; it never
	// sends anything or changes the page's data.
	const CC = (globalThis.Zen = globalThis.Zen || {});
	const shown = new Set();
	let subscribed = false;

	function place(g = CC.layer.geometry) {
		let y = null;
		for (const c of [...shown].reverse()) {
			const n = c.node;
			const w = n.offsetWidth;
			const h = n.offsetHeight;
			const card = g.card;
			const cx = card ? card.left + card.width / 2 : g.vw / 2;
			const left = Math.round(Math.max(12, Math.min(g.vw - w - 12, cx - w / 2)));
			if (y === null) y = card ? card.top - 8 - CC.hud.reserved() : 12 + h;
			let top = y - h;
			if (top < 8) top = card ? card.bottom + 8 : 12; // the message box is at the very top: go under it
			n.style.left = `${left}px`;
			n.style.top = `${Math.round(top)}px`;
			y = top - 8;
		}
	}

	class Callout {
		constructor({ message, actionLabel, onAction, onClose, icon = 'shield', role = 'status', className = '' }) {
			this.node = document.createElement('div');
			this.node.className = `z-ui z-banner z-pop z-hidden ${className}`.trim();
			this.node.setAttribute('role', role);
			const ico = document.createElement('span');
			ico.className = 'z-banner__ico';
			ico.append(CC.icons.svg(icon, 15));
			this.msg = document.createElement('span');
			this.msg.className = 'z-banner__msg';
			this.msg.textContent = message;
			const go = document.createElement('button');
			go.type = 'button';
			go.className = 'z-btn z-btn--primary';
			go.textContent = actionLabel;
			go.addEventListener('click', onAction);
			const close = document.createElement('button');
			close.type = 'button';
			close.className = 'z-iconBtn';
			close.setAttribute('aria-label', 'Dismiss');
			close.title = 'Dismiss';
			close.append(CC.icons.svg('close', 15));
			close.addEventListener('click', () => onClose?.());
			this.node.append(ico, this.msg, go, close);
			this.action = go;
			CC.layer.mount(this.node);
			if (!subscribed) {
				subscribed = true;
				CC.layer.onLayout(place);
			}
		}

		get visible() {
			return shown.has(this);
		}

		show(on = true) {
			if (on === this.visible) return;
			if (on) {
				shown.add(this);
				CC.layer.enter(this.node);
			} else {
				shown.delete(this);
				CC.layer.leave(this.node, { ms: 150 });
			}
			place();
		}

		remove() {
			this.show(false);
			setTimeout(() => this.node.remove(), 200);
		}
	}
	CC.Callout = Callout;
	/** The top edge of the highest visible callout (null when none), so the toast can stack above them. */
	CC.Callout.top = () => {
		let top = null;
		for (const c of shown) {
			const t = parseFloat(c.node.style.top);
			if (Number.isFinite(t) && (top === null || t < top)) top = t;
		}
		return top;
	};

	class SharedBanner {
		constructor() {
			this.callout = null;
			this.enabled = true;
			this.dismissed = false; // per page load: the user said "not now"
		}

		init() {
			this.callout = new Callout({
				message: 'Normal chats appear in everyone’s history on this account.',
				actionLabel: 'Start a private chat',
				onAction: () => {
					location.href = new URL(CC.site.privateChatPath, location.origin).href;
				},
				onClose: () => {
					this.dismissed = true;
					this.refresh();
				},
				className: 'z-shared'
			});
		}

		setEnabled(on) {
			this.enabled = on;
			this.refresh();
		}

		/** Show only on a brand-new normal chat: no conversation yet, not private, not dismissed. */
		refresh() {
			if (!this.callout) return;
			const fresh = CC.site.isNewChatPage(location.pathname) && !CC.site.conversationIdFromPath(location.pathname);
			const show = this.enabled && !this.dismissed && fresh && !CC.incognito?.isIncognito() && !!CC.site.privateChatPath;
			this.callout.show(show);
		}

		/** The node, for tests. */
		get node() {
			return this.callout?.node || null;
		}
	}

	CC.banner = new SharedBanner();
})();
