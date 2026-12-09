(() => {
	'use strict';

	// Claude's numbers, shown in Zen's status pill (content/hud.js) instead of inside claude.ai's own
	// header and toolbar. Nothing here touches the site's markup, so a redesign of claude.ai cannot break
	// or overlap it: the pill follows the message box wherever it goes.
	//   cache   - how long the prompt cache stays warm after the last answer
	//   session - the 5-hour usage window, with a marker for where you are in the window
	//   weekly  - the 7-day window (in the pill only once it matters; always in the breakdown)
	const CC = (globalThis.Zen = globalThis.Zen || {});

	const pad = (n) => String(n).padStart(2, '0');
	function formatSeconds(total) {
		return `${Math.floor(total / 60)}:${pad(total % 60)}`;
	}

	function formatResetCountdown(timestampMs) {
		const diffMs = timestampMs - Date.now();
		if (diffMs <= 0) return '0s';
		const totalSeconds = Math.floor(diffMs / 1000);
		if (totalSeconds < 60) return `${totalSeconds}s`;
		const totalMinutes = Math.round(totalSeconds / 60);
		if (totalMinutes < 60) return `${totalMinutes}m`;
		const hours = Math.floor(totalMinutes / 60);
		if (hours < 24) return `${hours}h ${totalMinutes % 60}m`;
		return `${Math.floor(hours / 24)}d ${hours % 24}h`;
	}

	const toneFor = (pct) => (pct >= 95 ? 'danger' : pct >= 80 ? 'warn' : '');

	class CounterUI {
		constructor({ onUsageRefresh } = {}) {
			this.onUsageRefresh = onUsageRefresh || null;
			this.cachedUntil = null;
			this.pendingCache = false;
			this.usage = null;
			this.showUsage = true;
			this.showTokens = true;
		}

		initialize() {
			// Opening the breakdown is a good moment to fetch fresh usage numbers.
			CC.hud.onOpen?.(() => this.onUsageRefresh?.());
		}

		applySettings(s) {
			this.showUsage = s.showUsage !== false;
			this.showTokens = s.showTokens !== false;
			this._renderCache();
			this._renderUsage();
		}

		// The old in-page anchors are gone; kept so callers stay simple.
		attach() {}
		attachHeader() {}
		attachUsageLine() {}

		setPendingCache(pending) {
			this.pendingCache = pending;
			this._renderCache();
		}

		setConversationMetrics({ cachedUntil } = {}) {
			this.pendingCache = false;
			this.cachedUntil = typeof cachedUntil === 'number' && cachedUntil > Date.now() ? cachedUntil : null;
			this._renderCache();
		}

		_renderCache() {
			if (!this.showTokens) return CC.hud.set('cache', null);
			const left = this.cachedUntil ? Math.ceil((this.cachedUntil - Date.now()) / 1000) : 0;
			if (left <= 0 && !this.pendingCache) {
				this.cachedUntil = null;
				return CC.hud.set('cache', null);
			}
			if (left <= 0) return CC.hud.set('cache', null);
			const time = formatSeconds(left);
			CC.hud.set('cache', {
				order: 20,
				icon: 'clock',
				text: this.pendingCache ? `Cache ${time}…` : `Cache ${time}`,
				tone: 'good',
				title: `Prompt cache warm for ${time}: messages sent now are cheaper and count less toward your limits`,
				detail: { label: 'Prompt cache', value: `warm for ${time}`, note: 'Reply within this time and Claude reuses the cached conversation.' }
			});
		}

		setUsage(usage) {
			this.usage = usage || null;
			this._renderUsage();
		}

		_window(w, hours, name) {
			if (!w || typeof w.utilization !== 'number') return null;
			const pct = Math.max(0, Math.min(100, w.utilization));
			const resetMs = w.resets_at ? Date.parse(w.resets_at) : null;
			const startMs = resetMs ? resetMs - hours * 3600e3 : null;
			const marker = resetMs ? Math.max(0, Math.min(100, ((Date.now() - startMs) / (resetMs - startMs)) * 100)) : null;
			const reset = resetMs ? `resets in ${formatResetCountdown(resetMs)}` : '';
			return { pct, marker, reset, name, rounded: Math.round(pct * 10) / 10 };
		}

		_renderUsage() {
			const u = this.usage;
			const session = this.showUsage ? this._window(u?.five_hour, 5, 'Session') : null;
			const weekly = this.showUsage ? this._window(u?.seven_day, 168, 'Weekly') : null;
			const pace = (w) => (w && CC.site.ui?.paceText ? CC.site.ui.paceText(w) : '');
			if (session) {
				CC.hud.set('session', {
					order: 30,
					ring: session.pct,
					text: `Session ${Math.round(session.pct)}%`,
					tone: toneFor(session.pct),
					title: `5-hour session: ${session.rounded}% used${session.reset ? `, ${session.reset}` : ''}`,
					detail: { label: 'Session (5 hours)', value: `${session.rounded}%${session.reset ? ` · ${session.reset}` : ''}`, pct: session.pct, marker: session.marker, tone: toneFor(session.pct), note: pace(u.five_hour).replace(/^ · /, '') || null }
				});
			} else CC.hud.set('session', null);
			if (weekly) {
				const loud = weekly.pct >= 70 || !session || weekly.pct > session.pct;
				CC.hud.set('weekly', {
					order: 40,
					ring: loud ? weekly.pct : undefined,
					text: loud ? `Week ${Math.round(weekly.pct)}%` : '', // quiet: breakdown only
					tone: toneFor(weekly.pct),
					title: `7-day limit: ${weekly.rounded}% used${weekly.reset ? `, ${weekly.reset}` : ''}`,
					detail: { label: 'Weekly (7 days)', value: `${weekly.rounded}%${weekly.reset ? ` · ${weekly.reset}` : ''}`, pct: weekly.pct, marker: weekly.marker, tone: toneFor(weekly.pct), note: pace(u.seven_day).replace(/^ · /, '') || null }
				});
			} else CC.hud.set('weekly', null);
		}

		tick() {
			if (this.cachedUntil || this.pendingCache) this._renderCache();
			if (this.usage) this._renderUsage(); // countdowns and the time markers move
		}
	}

	CC.ui = { CounterUI, formatResetCountdown };
})();
