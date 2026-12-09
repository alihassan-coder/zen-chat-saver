(() => {
	'use strict';

	// claude.ai page decorations: cache timer and usage in Zen's status pill (via ui.js), usage
	// alerts, and the session % badge. Registered as CC.site.ui; the shared
	// boot calls these hooks and nothing else in the extension depends on them.
	const CC = (globalThis.Zen = globalThis.Zen || {});

	let settings = { ...CC.store.DEFAULT_SETTINGS };
	let conversationId = null;
	let usageState = null;
	let usageResetMs = { five_hour: null, seven_day: null };
	let lastUsageSseMs = 0;
	let lastUsageUpdateMs = 0;
	let usageFetchInFlight = false;
	const rolloverHandled = { five_hour: null, seven_day: null };
	let ui = null;

	// ---- usage parsing (two payload shapes) ----
	function windowOf(w, hours, scale, toIso) {
		if (!w || typeof w.utilization !== 'number' || !Number.isFinite(w.utilization)) return null;
		return { utilization: Math.max(0, Math.min(100, w.utilization * scale)), resets_at: toIso(w.resets_at), window_hours: hours };
	}
	const isoOrNull = (v) => (typeof v === 'string' ? v : null);
	const epochToIso = (v) => (typeof v === 'number' && Number.isFinite(v) ? new Date(v * 1000).toISOString() : null);

	function parseUsageEndpoint(raw) {
		if (!raw || typeof raw !== 'object') return null;
		const five_hour = windowOf(raw.five_hour, 5, 1, isoOrNull);
		const seven_day = windowOf(raw.seven_day, 168, 1, isoOrNull);
		return five_hour || seven_day ? { five_hour, seven_day } : null;
	}

	function parseMessageLimit(raw) {
		if (!raw?.windows || typeof raw.windows !== 'object') return null;
		const five_hour = windowOf(raw.windows['5h'], 5, 100, epochToIso);
		const seven_day = windowOf(raw.windows['7d'], 168, 100, epochToIso);
		return five_hour || seven_day ? { five_hour, seven_day } : null;
	}

	function applyUsage(usage, source) {
		if (!usage) return;
		usageState = usage;
		lastUsageUpdateMs = Date.now();
		if (source === 'sse') lastUsageSseMs = lastUsageUpdateMs;
		usageResetMs.five_hour = usage.five_hour?.resets_at ? Date.parse(usage.five_hour.resets_at) : null;
		usageResetMs.seven_day = usage.seven_day?.resets_at ? Date.parse(usage.seven_day.resets_at) : null;
		ui.setUsage(usage);
		updateBadge();
		maybeAlert(usage);
	}

	async function refreshUsage() {
		const orgId = CC.site.org();
		if (!orgId || usageFetchInFlight) return;
		usageFetchInFlight = true;
		try {
			applyUsage(parseUsageEndpoint(await CC.bridge.request('usage', { orgId }, { timeoutMs: 15000 })), 'usage');
		} catch {
			/* offline or signed out */
		} finally {
			usageFetchInFlight = false;
		}
	}

	// ---- alerts: one heads-up at 80% and one at 95% per window, plus a pace hint ----
	function resetText(iso) {
		const ms = Date.parse(iso) - Date.now();
		if (!Number.isFinite(ms) || ms <= 0) return '';
		const mins = Math.round(ms / 60000);
		if (mins < 60) return ` · resets in ${mins}m`;
		const h = Math.floor(mins / 60);
		return h < 24 ? ` · resets in ${h}h ${mins % 60}m` : ` · resets in ${Math.floor(h / 24)}d ${h % 24}h`;
	}

	/** "At this pace you hit the limit in 1h 20m", only when that happens before the window resets. */
	function paceText(w) {
		const resetMs = Date.parse(w.resets_at);
		const total = w.window_hours * 3600e3;
		const elapsed = total - (resetMs - Date.now());
		if (!Number.isFinite(resetMs) || elapsed < total * 0.05 || w.utilization < 40) return '';
		const msToFull = ((100 - w.utilization) / w.utilization) * elapsed;
		if (Date.now() + msToFull >= resetMs) return '';
		const mins = Math.max(1, Math.round(msToFull / 60000));
		return ` · at this pace, full in ${mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`}`;
	}

	function maybeAlert(usage) {
		if (!settings.usageAlerts) return;
		let seen = {};
		try {
			seen = JSON.parse(localStorage.getItem('zen_alerts') || '{}');
		} catch {
			/* storage unavailable: alerts may repeat, which is acceptable */
		}
		for (const [key, name] of [['five_hour', 'Session'], ['seven_day', 'Weekly']]) {
			const w = usage[key];
			if (!w) continue;
			const level = w.utilization >= 95 ? 95 : w.utilization >= 80 ? 80 : 0;
			const id = `${key}:${Math.round(Date.parse(w.resets_at) / 60000)}`; // minute precision tolerates jitter
			if (level > (seen[id] || 0)) {
				seen[id] = level;
				CC.toast(`${name} limit at ${Math.round(w.utilization)}%${resetText(w.resets_at)}${paceText(w)}`, 6000);
			}
		}
		try {
			localStorage.setItem('zen_alerts', JSON.stringify(Object.fromEntries(Object.entries(seen).slice(-6))));
		} catch {
			/* ignore */
		}
	}

	function updateBadge() {
		const rt = globalThis.browser?.runtime || globalThis.chrome?.runtime;
		if (!rt?.sendMessage) return;
		const pct = usageState?.five_hour?.utilization;
		const text = settings.showBadge && typeof pct === 'number' ? String(Math.round(pct)) : '';
		try {
			rt.sendMessage({ type: 'cc:badge', text, pct: typeof pct === 'number' ? pct : 0 })?.catch?.(() => {});
		} catch {
			/* extension reloaded; this tab is orphaned until it reloads */
		}
	}

	// ---- hooks called by content/boot.js ----
	// Refresh the conversation when the user switches between edited / regenerated branches.
	function watchBranchSwitcher(refresh) {
		let observer = null;
		document.addEventListener('click', (e) => {
			if (!conversationId) return;
			const btn = e.target.closest('button[aria-label="Previous"], button[aria-label="Next"]');
			const spans = btn?.closest('.inline-flex')?.querySelectorAll('span') || [];
			const indicator = Array.from(spans).find((s) => /^\d+\s*\/\s*\d+$/.test(s.textContent.trim()));
			if (!indicator) return;
			const original = indicator.textContent;
			observer?.disconnect();
			observer = new MutationObserver(() => {
				if (indicator.textContent === original) return;
				observer.disconnect();
				observer = null;
				refresh();
			});
			observer.observe(indicator, { childList: true, characterData: true, subtree: true });
			setTimeout(() => {
				observer?.disconnect();
				observer = null;
			}, 60000);
		});
	}

	CC.site.ui = {
		init({ refreshConversation }) {
			ui = new CC.ui.CounterUI({ onUsageRefresh: refreshUsage });
			ui.initialize();
			watchBranchSwitcher(refreshConversation);
		},
		applySettings(s) {
			settings = s;
			ui?.applySettings(s);
			updateBadge();
		},
		onUrlChange(id) {
			conversationId = id;
			if (!id) ui.setConversationMetrics();
			if (!usageState) refreshUsage();
		},
		onMetrics: (m) => ui.setConversationMetrics(m ? { totalTokens: m.tokens, cachedUntil: m.cachedUntil } : undefined),
		onGenerationStart() {
			if (conversationId) ui.setPendingCache(true);
		},
		onMessageLimit: (raw) => applyUsage(parseMessageLimit(raw), 'sse'),
		paceText,
		tick() {
			ui.tick();
			const now = Date.now();
			for (const key of ['five_hour', 'seven_day']) {
				const at = usageResetMs[key];
				if (at && now >= at && rolloverHandled[key] !== at) {
					rolloverHandled[key] = at;
					refreshUsage();
				}
			}
			// Hourly safety refresh when no stream event has updated usage.
			const HOUR = 3600e3;
			if (!document.hidden && now - lastUsageSseMs > HOUR && now - lastUsageUpdateMs > HOUR) refreshUsage();
		}
	};
})();
