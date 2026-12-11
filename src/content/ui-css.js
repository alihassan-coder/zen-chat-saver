(() => {
	'use strict';

	// Styles for everything Zen draws on a chat site. They live inside Zen's shadow root (content/layer.js),
	// so they cannot touch the site and the site cannot touch them. Theme follows what the site paints
	// (data-theme on the host).
	//
	// Look: "White, black and orange" (the same tokens as src/core/theme.css) with a warm lantern gold for what you
	// chose to keep. Every floating surface is a thin sheet of glass: a translucent tint over a blurred,
	// saturated backdrop, a faint sheen that is lighter at the top, a 1px lit top edge, a hairline rim and a
	// small soft shadow. It is kept compact and quiet so it reads as part of the site, not an app on top of it.
	//
	// Motion: transform + opacity only, strong ease-out, entries ~200ms, exits faster, nothing for
	// keyboard-opened UI (layer.js skips the "from" state), hover only on fine pointers, and a calm
	// cross-fade under reduced motion.
	const CC = (globalThis.Zen = globalThis.Zen || {});

	CC.css = String.raw`
:host {
	/* colour: light (paper) - mirrors src/core/theme.css */
	--z-bg: #f5f5f7; --z-surface: #ffffff; --z-raised: #ffffff; --z-sunken: #ebebf0; --z-sel: #e8e8ed;
	--z-text: #1d1d1f; --z-text-2: #424245; --z-text-3: #6c6d66;
	--z-line: rgba(29, 29, 31, 0.09); --z-line-strong: rgba(29, 29, 31, 0.16);
	--z-hover: rgba(29, 29, 31, 0.05); --z-press: rgba(29, 29, 31, 0.085);
	--z-accent: #d9480f; --z-accent-hover: #c2410c; --z-accent-ink: #ffffff; --z-accent-soft: rgba(217, 72, 15, 0.13); --z-accent-glow: rgba(217, 72, 15, 0.3);
	--z-lantern: #d9480f; --z-lantern-soft: rgba(217, 72, 15, 0.13); --z-lantern-ink: #8a5d14;
	--z-warn: #d9480f; --z-warn-soft: rgba(217, 72, 15, 0.14); --z-danger: #b5412f; --z-danger-soft: rgba(181, 65, 47, 0.1);
	/* glass */
	--z-glass: rgba(250, 250, 248, 0.84);
	--z-glass-strong: rgba(250, 250, 248, 0.9);
	--z-glass-sheen: linear-gradient(180deg, rgba(255, 255, 255, 0.7) 0%, rgba(255, 255, 255, 0.18) 38%, rgba(255, 255, 255, 0) 100%);
	--z-glass-edge: inset 0 1px 0 rgba(255, 255, 255, 0.95), inset 0 0 0 1px rgba(29, 29, 31, 0.085);
	--z-glass-blur: blur(20px) saturate(180%);
	--z-glass-blur-lg: blur(32px) saturate(185%);
	--z-shadow-sm: 0 1px 2px rgba(20, 20, 20, 0.06), 0 4px 12px -4px rgba(20, 20, 20, 0.12);
	--z-shadow: 0 1px 2px rgba(20, 20, 20, 0.05), 0 10px 28px -8px rgba(20, 20, 20, 0.2), 0 24px 56px -24px rgba(20, 20, 20, 0.18);
	--z-well: rgba(29, 29, 31, 0.045);
	--z-overlay: rgba(18, 18, 18, 0.26);
	--z-scroll: rgba(29, 29, 31, 0.18); --z-scroll-hover: rgba(29, 29, 31, 0.32);
	/* type */
	--z-font: "Zen Sans", ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
	--z-mono: "Zen Mono", ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
	/* motion (Emil / transitions.dev tokens) */
	--z-ease: cubic-bezier(0.23, 1, 0.32, 1);
	--z-ease-move: cubic-bezier(0.77, 0, 0.175, 1);
	--z-dur-press: 120ms; --z-dur-fast: 160ms; --z-dur: 220ms; --z-dur-exit: 150ms;
	color-scheme: light;
}
:host([data-theme="dark"]) {
	/* colour: dark (the charcoal room) */
	--z-bg: #0b0b0c; --z-surface: #1c1c1e; --z-raised: #2a2a29; --z-sunken: #000000; --z-sel: #2c2c2e;
	--z-text: #f5f5f7; --z-text-2: #c8c9c3; --z-text-3: #9a9b95;
	--z-line: rgba(245, 245, 247, 0.08); --z-line-strong: rgba(245, 245, 247, 0.15);
	--z-hover: rgba(245, 245, 247, 0.06); --z-press: rgba(245, 245, 247, 0.1);
	--z-accent: #ff9f0a; --z-accent-hover: #ffb340; --z-accent-ink: #1a0e00; --z-accent-soft: rgba(255, 159, 10, 0.17); --z-accent-glow: rgba(255, 159, 10, 0.38);
	--z-lantern: #ff9f0a; --z-lantern-soft: rgba(255, 159, 10, 0.14); --z-lantern-ink: #e9c283;
	--z-warn: #ff9f0a; --z-warn-soft: rgba(255, 159, 10, 0.15); --z-danger: #e5806f; --z-danger-soft: rgba(229, 128, 111, 0.14);
	--z-glass: rgba(36, 36, 35, 0.82);
	--z-glass-strong: rgba(30, 30, 29, 0.86);
	--z-glass-sheen: linear-gradient(180deg, rgba(255, 255, 255, 0.075) 0%, rgba(255, 255, 255, 0.02) 40%, rgba(255, 255, 255, 0) 100%);
	--z-glass-edge: inset 0 1px 0 rgba(255, 255, 255, 0.1), inset 0 0 0 1px rgba(245, 245, 247, 0.085);
	--z-shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35), 0 4px 14px -4px rgba(0, 0, 0, 0.45);
	--z-shadow: 0 1px 2px rgba(0, 0, 0, 0.3), 0 12px 32px -8px rgba(0, 0, 0, 0.55), 0 28px 64px -24px rgba(0, 0, 0, 0.5);
	--z-well: rgba(245, 245, 247, 0.05);
	--z-overlay: rgba(0, 0, 0, 0.45);
	--z-scroll: rgba(245, 245, 247, 0.16); --z-scroll-hover: rgba(245, 245, 247, 0.3);
	color-scheme: dark;
}
:host([data-panic]) .z-ui { visibility: hidden !important; }
/* Something on its way out never catches a click meant for the page underneath. */
[data-state="leaving"], [data-state="leaving"] * { pointer-events: none !important; }
*, *::before, *::after { box-sizing: border-box; }
.z-ui { font-family: var(--z-font); font-size: 13px; line-height: 1.4; color: var(--z-text); -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility; letter-spacing: 0; font-feature-settings: "ss01", "cv11"; }
.z-hidden { display: none !important; }
button { font: inherit; color: inherit; margin: 0; -webkit-tap-highlight-color: transparent; }
svg { display: block; flex: none; }
:focus { outline: none; }
:focus-visible { outline: 2px solid var(--z-accent); outline-offset: 2px; }
[tabindex="-1"]:focus, [tabindex="-1"]:focus-visible { outline: none; }
.z-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.z-num, .z-tnum { font-variant-numeric: tabular-nums; }
::selection { background: var(--z-accent-soft); }

/* ---------- glass: one material for every floating surface ----------
   tint (opaque enough for 4.5:1 text over any page) + sheen + lit top edge + hairline rim + soft shadow */
.z-glass, .z-panel, .z-hudPop, .z-hud, .z-fab, .z-toast, .z-banner, .z-dialog, .z-chip--done {
	background-color: var(--z-glass);
	background-image: var(--z-glass-sheen);
	-webkit-backdrop-filter: var(--z-glass-blur);
	backdrop-filter: var(--z-glass-blur);
	box-shadow: var(--z-glass-edge), var(--z-shadow-sm);
}
.z-panel, .z-hudPop, .z-dialog { background-color: var(--z-glass-strong); -webkit-backdrop-filter: var(--z-glass-blur-lg); backdrop-filter: var(--z-glass-blur-lg); box-shadow: var(--z-glass-edge), var(--z-shadow); }

/* ---------- shared controls ---------- */
.z-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 12px; font-size: 12.5px; font-weight: 560; line-height: 1; white-space: nowrap; color: var(--z-text); background: var(--z-well); border: 0; border-radius: 9px; box-shadow: inset 0 0 0 1px var(--z-line); cursor: pointer; transition: transform var(--z-dur-press) var(--z-ease), background-color var(--z-dur-fast) ease, box-shadow var(--z-dur-fast) ease; }
.z-btn:active:not(:disabled) { transform: scale(0.97); }
.z-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.z-btn--primary { color: var(--z-accent-ink); background: var(--z-accent); background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0)); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 1px 2px rgba(0, 0, 0, 0.14), 0 4px 12px -6px var(--z-accent-glow); }
.z-btn--ghost { background: transparent; box-shadow: none; }
.z-btn--block { width: 100%; }
.z-iconBtn { display: inline-grid; place-items: center; width: 26px; height: 26px; padding: 0; color: var(--z-text-3); background: none; border: 0; border-radius: 8px; cursor: pointer; transition: transform var(--z-dur-press) var(--z-ease), background-color var(--z-dur-fast) ease, color var(--z-dur-fast) ease; }
.z-iconBtn:active { transform: scale(0.92); }
.z-input { display: block; width: 100%; height: 32px; padding: 0 11px; font: inherit; font-size: 13px; color: var(--z-text); background: var(--z-well); border: 0; border-radius: 9px; box-shadow: inset 0 0 0 1px var(--z-line); transition: background-color var(--z-dur-fast) ease, box-shadow var(--z-dur-fast) ease; }
.z-input::placeholder { color: var(--z-text-3); }
.z-input::-webkit-search-cancel-button { -webkit-appearance: none; }
.z-input:focus { background: var(--z-surface); box-shadow: inset 0 0 0 1px var(--z-accent), 0 0 0 3px var(--z-accent-soft); outline: none; }
:host([data-theme="dark"]) .z-input:focus { background: rgba(0, 0, 0, 0.25); }
.z-link { padding: 0; font: inherit; font-size: 12px; font-weight: 580; color: var(--z-accent); background: none; border: 0; border-radius: 4px; cursor: pointer; }
:host(:not([data-theme="dark"])) .z-link { color: var(--z-accent-hover); }
.z-kbd { display: inline-block; min-width: 18px; padding: 1px 5px; font: 500 10.5px/1.4 var(--z-mono); text-align: center; color: var(--z-text-3); background: var(--z-well); border-radius: 5px; box-shadow: inset 0 0 0 1px var(--z-line), inset 0 -1px 0 var(--z-line); }
@media (hover: hover) and (pointer: fine) {
	.z-btn:hover:not(:disabled) { background-color: var(--z-hover); box-shadow: inset 0 0 0 1px var(--z-line-strong); }
	.z-btn--primary:hover:not(:disabled) { background-color: var(--z-accent-hover); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 1px 2px rgba(0, 0, 0, 0.14), 0 6px 16px -6px var(--z-accent-glow); }
	.z-btn--ghost:hover:not(:disabled) { background: var(--z-hover); box-shadow: none; }
	.z-iconBtn:hover { background: var(--z-hover); color: var(--z-text); }
	.z-link:hover { text-decoration: underline; text-underline-offset: 2px; }
}

/* ---------- dock: the Zen button and the Save chip ---------- */
.z-dock { position: fixed; left: 0; top: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; pointer-events: none; transform-origin: bottom right; }
.z-dock > * { pointer-events: auto; }
.z-dock[data-row] { flex-direction: row-reverse; align-items: center; }
.z-fab { position: relative; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; color: var(--z-accent); border: 0; border-radius: 50%; cursor: pointer; transition: transform var(--z-dur-press) var(--z-ease), box-shadow var(--z-dur) ease; }
.z-fab > svg:not(.z-fab__ring) { width: 19px; height: 19px; }
.z-fab:active { transform: scale(0.94); }
.z-fab[aria-expanded="true"] { box-shadow: var(--z-glass-edge), 0 0 0 3px var(--z-accent-soft), var(--z-shadow-sm); }
/* The ring: how full this chat is. A faint track, a orange arc with a soft glow, amber then red as it fills. */
.z-fab__ring { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); pointer-events: none; overflow: visible; }
.z-fab__ring circle { fill: none; stroke-width: 2.2; }
.z-fab__track { stroke: transparent; }
.z-fab__fill { stroke: var(--z-accent); stroke-linecap: round; filter: drop-shadow(0 0 1.6px var(--z-accent-glow)); transition: stroke-dashoffset 600ms var(--z-ease), stroke 200ms ease, opacity 200ms ease; }
.z-fab__fill[data-empty] { opacity: 0; }
.z-fab[data-tone="warn"] .z-fab__fill { stroke: var(--z-warn); filter: drop-shadow(0 0 1.6px var(--z-warn-soft)); }
.z-fab[data-tone="danger"] .z-fab__fill { stroke: var(--z-danger); filter: drop-shadow(0 0 1.6px var(--z-danger-soft)); }
.z-fab__dot { position: absolute; top: 0; right: 0; width: 8px; height: 8px; border-radius: 50%; background: var(--z-lantern); box-shadow: 0 0 0 2px var(--z-bg); }
@media (hover: hover) and (pointer: fine) {
	.z-fab:hover { transform: translateY(-1px); box-shadow: var(--z-glass-edge), 0 2px 4px rgba(0, 0, 0, 0.08), 0 8px 18px -6px rgba(0, 0, 0, 0.25); }
	.z-fab:hover:active { transform: scale(0.94); }
}
/* Save chip: the one primary action (orange) until the chat is kept, then a glass "Saved · N" in lantern gold. */
.z-chip { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 11px 0 9px; font-size: 12px; font-weight: 600; line-height: 1; white-space: nowrap; font-variant-numeric: tabular-nums; color: var(--z-accent-ink); background-color: var(--z-accent); background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0)); border: 0; border-radius: 999px; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 1px 2px rgba(0, 0, 0, 0.12), 0 4px 12px -6px var(--z-accent-glow); cursor: pointer; transition: transform var(--z-dur-press) var(--z-ease), background-color var(--z-dur) ease, color var(--z-dur) ease, box-shadow var(--z-dur) ease; }
.z-chip svg { width: 13px; height: 13px; }
.z-chip:active:not(:disabled) { transform: scale(0.96); }
.z-chip:disabled { color: var(--z-text-3); background-color: var(--z-glass); background-image: var(--z-glass-sheen); -webkit-backdrop-filter: var(--z-glass-blur); backdrop-filter: var(--z-glass-blur); box-shadow: var(--z-glass-edge), var(--z-shadow-sm); cursor: not-allowed; }
.z-chip.z-chip--done { color: var(--z-lantern-ink); background-color: var(--z-glass); background-image: var(--z-glass-sheen); -webkit-backdrop-filter: var(--z-glass-blur); backdrop-filter: var(--z-glass-blur); box-shadow: var(--z-glass-edge), var(--z-shadow-sm); }
.z-chip--done > span:first-child { display: grid; place-items: center; width: 15px; height: 15px; margin-left: -2px; color: var(--z-lantern); background: var(--z-lantern-soft); border-radius: 50%; }
.z-chip--done svg { width: 10px; height: 10px; stroke-width: 2.6; animation: z-check-in 260ms var(--z-ease) both; }
.z-chip--done svg path { stroke-dasharray: 24; stroke-dashoffset: 24; animation: z-draw 340ms 80ms var(--z-ease) forwards; }
@keyframes z-check-in { from { opacity: 0; transform: rotate(-35deg) scale(0.6); } }
@keyframes z-draw { to { stroke-dashoffset: 0; } }
@media (hover: hover) and (pointer: fine) {
	.z-chip:hover:not(:disabled):not(.z-chip--done) { background-color: var(--z-accent-hover); }
	.z-chip--done:hover { box-shadow: var(--z-glass-edge), inset 0 0 0 1px var(--z-lantern-soft), var(--z-shadow-sm); }
}

/* ---------- popovers share one entrance (origin-aware: transform-origin is set from the trigger) ---------- */
.z-pop { opacity: 1; transform: none; transition: opacity var(--z-dur) var(--z-ease), transform var(--z-dur) var(--z-ease); }
.z-pop[data-state="from"] { opacity: 0; transform: translateY(4px) scale(0.97); }
.z-pop[data-state="leaving"] { opacity: 0; transform: translateY(2px) scale(0.99); transition-duration: var(--z-dur-exit); }
.z-pop[data-instant] { transition: none; }

/* ---------- panel ---------- */
.z-panel { position: fixed; left: 0; top: 0; display: flex; flex-direction: column; width: 320px; max-width: calc(100vw - 24px); max-height: min(580px, calc(100vh - 96px)); overflow: hidden; color: var(--z-text); border-radius: 20px; pointer-events: auto; transform-origin: bottom right; }
.z-pHead { display: flex; align-items: center; gap: 9px; padding: 10px 8px 8px 11px; }
.z-pTitle { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.z-pTitle b { font-size: 13.5px; font-weight: 650; line-height: 1.25; letter-spacing: -0.01em; }
.z-pTitle span { font-size: 11px; line-height: 1.3; color: var(--z-text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.z-pMark { display: grid; place-items: center; flex: none; width: 28px; height: 28px; color: var(--z-accent); background: var(--z-accent-soft); background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.14), rgba(255, 255, 255, 0)); border-radius: 9px; box-shadow: inset 0 0 0 1px var(--z-line); }
.z-pMark svg { width: 18px; height: 18px; }
/* Segmented control: a glass pill slides under the selected tab (--x / --w come from panel.js). */
.z-tabs { position: relative; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; margin: 0 10px 4px; padding: 3px; background: var(--z-well); border-radius: 11px; box-shadow: inset 0 0 0 1px var(--z-line); }
.z-tabs::before { content: ""; position: absolute; top: 3px; bottom: 3px; left: 3px; width: var(--w, 0px); transform: translateX(var(--x, 0px)); background: var(--z-surface); background-image: var(--z-glass-sheen); border-radius: 8px; box-shadow: inset 0 0 0 1px var(--z-line), 0 1px 2px rgba(0, 0, 0, 0.08), 0 2px 6px -2px rgba(0, 0, 0, 0.1); transition: transform 250ms var(--z-ease), width 250ms var(--z-ease); }
:host([data-theme="dark"]) .z-tabs::before { background-color: rgba(255, 255, 255, 0.1); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), inset 0 0 0 1px rgba(255, 255, 255, 0.06), 0 1px 3px rgba(0, 0, 0, 0.35); }
.z-tabs[data-instant]::before { transition: none; }
.z-tab { position: relative; z-index: 1; height: 26px; padding: 0 6px; font-size: 12px; font-weight: 560; color: var(--z-text-3); background: none; border: 0; border-radius: 8px; cursor: pointer; transition: color var(--z-dur-fast) ease, transform var(--z-dur-press) var(--z-ease); }
.z-tab:active { transform: scale(0.97); }
.z-tab[aria-selected="true"] { color: var(--z-text); }
@media (hover: hover) and (pointer: fine) { .z-tab:hover:not([aria-selected="true"]) { color: var(--z-text-2); } }
.z-pBody { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 4px 0 4px; scrollbar-width: thin; scrollbar-color: var(--z-scroll) transparent; }
.z-pBody::-webkit-scrollbar { width: 9px; }
.z-pBody::-webkit-scrollbar-track { background: transparent; }
.z-pBody::-webkit-scrollbar-thumb { background: var(--z-scroll); background-clip: padding-box; border: 3px solid transparent; border-radius: 99px; }
.z-pBody::-webkit-scrollbar-thumb:hover { background-color: var(--z-scroll-hover); }
.z-sec { padding: 9px 12px; }
.z-sec + .z-sec { box-shadow: inset 0 1px 0 var(--z-line); }
.z-label { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 7px; font-size: 10.5px; font-weight: 650; letter-spacing: 0.07em; text-transform: uppercase; color: var(--z-text-3); }
.z-hint { font-size: 12.5px; line-height: 1.45; color: var(--z-text-2); }
.z-hint + .z-row, .z-hint + .z-btn { margin-top: 9px; }
.z-row { display: flex; gap: 6px; }
.z-row > .z-btn { flex: 1; }
.z-muted { color: var(--z-text-3); }

/* meter (context, uorange) */
.z-meter { display: grid; gap: 7px; }
.z-meterTop { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 12px; }
.z-meterTop b { font-size: 18px; font-weight: 650; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.z-meterTop span { color: var(--z-text-3); font-variant-numeric: tabular-nums; }
.z-track { position: relative; height: 5px; overflow: hidden; background: var(--z-well); border-radius: 99px; box-shadow: inset 0 0 0 1px var(--z-line); }
.z-fill { position: absolute; inset: 0 auto 0 0; width: 100%; background: linear-gradient(90deg, color-mix(in srgb, var(--z-accent) 70%, transparent), var(--z-accent)); border-radius: 99px; transform-origin: left; transition: transform 500ms var(--z-ease), background-color 200ms ease; }
.z-fill[data-tone="warn"] { background: var(--z-warn); }
.z-fill[data-tone="danger"] { background: var(--z-danger); }
.z-marker { position: absolute; top: -2px; bottom: -2px; width: 2px; margin-left: -1px; background: var(--z-text-2); border-radius: 1px; opacity: 0.55; }

/* quick actions */
.z-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.z-act { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 7px 8px; text-align: left; color: var(--z-text); background: var(--z-well); border: 0; border-radius: 12px; box-shadow: inset 0 0 0 1px var(--z-line); cursor: pointer; transition: transform var(--z-dur-press) var(--z-ease), background-color var(--z-dur-fast) ease, box-shadow var(--z-dur-fast) ease; }
.z-act:active:not(:disabled) { transform: scale(0.97); }
.z-act:disabled { opacity: 0.45; cursor: not-allowed; }
.z-act--primary { color: var(--z-accent-ink); background-color: var(--z-accent); background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.16), rgba(255, 255, 255, 0)); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 4px 12px -6px var(--z-accent-glow); }
.z-actIco { display: grid; place-items: center; flex: none; width: 26px; height: 26px; color: var(--z-accent); background: var(--z-surface); border-radius: 8px; box-shadow: inset 0 0 0 1px var(--z-line), 0 1px 2px rgba(0, 0, 0, 0.05); }
:host([data-theme="dark"]) .z-actIco { background: rgba(255, 255, 255, 0.07); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06); }
.z-actIco svg { width: 14px; height: 14px; }
.z-act--primary .z-actIco, :host([data-theme="dark"]) .z-act--primary .z-actIco { color: var(--z-accent); background: var(--z-accent-ink); box-shadow: none; }
.z-actText { display: flex; flex-direction: column; min-width: 0; }
.z-actText b { font-size: 12px; font-weight: 600; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.z-actText small { font-size: 10.5px; line-height: 1.3; color: var(--z-text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.z-act--primary .z-actText small { color: inherit; opacity: 0.8; }
@media (hover: hover) and (pointer: fine) {
	.z-act:hover:not(:disabled):not(.z-act--primary) { background-color: var(--z-hover); box-shadow: inset 0 0 0 1px var(--z-line-strong); }
	.z-act--primary:hover { background-color: var(--z-accent-hover); }
}

/* lists */
.z-find { position: relative; margin: 4px 10px 4px; }
.z-find svg { position: absolute; left: 10px; top: 50%; width: 14px; height: 14px; transform: translateY(-50%); color: var(--z-text-3); pointer-events: none; }
.z-find .z-input { padding-left: 31px; padding-right: 40px; }
.z-find .z-kbd { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); }
.z-list { display: flex; flex-direction: column; gap: 1px; padding: 2px 6px 6px; }
.z-group { margin: 9px 6px 3px; }
.z-item { position: relative; display: flex; align-items: center; gap: 9px; width: 100%; min-width: 0; min-height: 38px; padding: 5px 6px; text-align: left; color: inherit; background: none; border: 0; border-radius: 11px; cursor: pointer; transition: background-color 120ms ease, box-shadow 120ms ease, transform var(--z-dur-press) var(--z-ease); }
.z-item:active:not([aria-disabled="true"]) { transform: scale(0.985); }
.z-item[aria-disabled="true"] { opacity: 0.42; cursor: default; }
.z-item[data-active] { background: var(--z-hover); }
.z-item:focus-visible { outline: none; background: var(--z-hover); box-shadow: inset 0 0 0 1.5px var(--z-accent); }
.z-itemIco { display: grid; place-items: center; flex: none; width: 26px; height: 26px; color: var(--z-text-2); background: var(--z-well); border-radius: 8px; box-shadow: inset 0 0 0 1px var(--z-line); }
.z-itemIco svg { width: 14px; height: 14px; }
.z-itemText { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.z-itemTitle { font-size: 12.5px; font-weight: 560; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.z-itemBody { font-size: 11.5px; line-height: 1.3; color: var(--z-text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.z-itemSide { flex: none; display: flex; align-items: center; gap: 4px; padding-right: 4px; }
.z-empty { display: grid; justify-items: center; gap: 5px; padding: 20px 16px; text-align: center; font-size: 12px; color: var(--z-text-3); }
.z-empty b { color: var(--z-text); font-size: 13px; font-weight: 600; }
.z-empty svg { color: var(--z-text-3); opacity: 0.7; margin-bottom: 2px; }
.z-pFoot { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 9px 12px; box-shadow: inset 0 1px 0 var(--z-line); }
.z-guide { display: grid; gap: 2px; padding: 7px 0; }
.z-guide + .z-guide { box-shadow: inset 0 1px 0 var(--z-line); }
.z-guide b { font-size: 12.5px; font-weight: 600; }
.z-guide span { font-size: 12px; line-height: 1.45; color: var(--z-text-2); }
.z-where { display: inline-flex; align-items: center; gap: 5px; width: fit-content; font-size: 11px; font-weight: 580; color: var(--z-accent); }
:host(:not([data-theme="dark"])) .z-where { color: var(--z-accent-hover); }
.z-form { display: grid; gap: 10px; padding: 4px 12px 12px; }
.z-field span { display: block; margin-bottom: 5px; font-size: 11.5px; font-weight: 560; color: var(--z-text-2); }
/* hover: a soft glass pill under the row */
@media (hover: hover) and (pointer: fine) {
	.z-item:hover:not([aria-disabled="true"]) { background: var(--z-hover); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), inset 0 0 0 1px var(--z-line); }
	:host(:not([data-theme="dark"])) .z-item:hover:not([aria-disabled="true"]) { background: rgba(255, 255, 255, 0.7); box-shadow: inset 0 0 0 1px var(--z-line), 0 1px 2px rgba(0, 0, 0, 0.04); }
}

/* connection check (Guide tab) */
.z-diag { display: grid; gap: 0; }
.z-diagRow { display: flex; align-items: center; gap: 8px; min-height: 24px; font-size: 12px; }
.z-diagDot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--z-text-3); opacity: 0.6; }
.z-diagRow[data-ok="yes"] .z-diagDot { background: var(--z-accent); opacity: 1; box-shadow: 0 0 0 3px var(--z-accent-soft); }
.z-diagRow[data-ok="no"] .z-diagDot { background: var(--z-danger); opacity: 1; box-shadow: 0 0 0 3px var(--z-danger-soft); }
.z-diagKey { flex: 1; min-width: 0; color: var(--z-text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.z-diagVal { flex: none; max-width: 55%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: right; font-size: 11.5px; font-variant-numeric: tabular-nums; color: var(--z-text-3); }
.z-diagRow[data-ok="no"] .z-diagVal { color: var(--z-danger); }

/* ---------- HUD: a quiet status line resting on the mesorange box ---------- */
.z-hud { position: fixed; left: 0; top: 0; display: flex; align-items: center; gap: 0; height: 22px; padding: 0 3px; font-size: 11px; font-weight: 520; line-height: 1; white-space: nowrap; color: var(--z-text-2); border: 0; border-radius: 999px; box-shadow: var(--z-glass-edge), 0 1px 2px rgba(0, 0, 0, 0.06); pointer-events: auto; cursor: pointer; transition: opacity var(--z-dur) var(--z-ease), transform var(--z-dur-press) var(--z-ease), box-shadow var(--z-dur-fast) ease; }
:host([data-theme="dark"]) .z-hud { box-shadow: var(--z-glass-edge), 0 1px 3px rgba(0, 0, 0, 0.3); }
.z-hud:active { transform: scale(0.97); }
.z-hud[data-quiet] { opacity: 0.82; }
.z-hud[data-quiet]:hover, .z-hud[data-quiet]:focus-visible, .z-hud[aria-expanded="true"] { opacity: 1; }
.z-hud[aria-expanded="true"] { box-shadow: var(--z-glass-edge), 0 0 0 3px var(--z-accent-soft); }
.z-seg { display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 6px; }
.z-seg + .z-seg { margin-left: 1px; }
.z-seg + .z-seg::before { content: ""; width: 2px; height: 2px; margin: 0 6px 0 -6px; border-radius: 50%; background: var(--z-text-3); opacity: 0.5; }
.z-seg svg:not(.z-ring) { width: 11px; height: 11px; color: var(--z-text-3); }
.z-segText { display: inline-flex; align-items: baseline; }
.z-seg .z-num { font-family: var(--z-mono); font-size: 10.5px; font-weight: 500; letter-spacing: -0.02em; color: var(--z-text); }
.z-seg .z-unit { color: var(--z-text-3); white-space: pre; }
.z-seg[data-tone="warn"], .z-seg[data-tone="warn"] .z-num { color: var(--z-warn); }
.z-seg[data-tone="danger"], .z-seg[data-tone="danger"] .z-num { color: var(--z-danger); font-weight: 650; }
.z-seg[data-tone="good"] svg:not(.z-ring), .z-seg[data-tone="good"] .z-num { color: var(--z-accent); }
:host(:not([data-theme="dark"])) .z-seg[data-tone="good"] .z-num { color: var(--z-accent-hover); }
/* the cache is still being written: the time shimmers until it settles */
.z-seg[data-pending] .z-segText { background: linear-gradient(90deg, var(--z-text-3) 0%, var(--z-text-3) 35%, var(--z-text) 50%, var(--z-text-3) 65%, var(--z-text-3) 100%); background-size: 250% 100%; -webkit-background-clip: text; background-clip: text; animation: z-shimmer 1.6s linear infinite; }
.z-seg[data-pending] .z-segText > * { color: transparent; }
@keyframes z-shimmer { from { background-position: 100% 0; } to { background-position: -150% 0; } }
.z-ring { width: 11px; height: 11px; transform: rotate(-90deg); color: var(--z-accent); }
.z-seg[data-tone="warn"] .z-ring { color: var(--z-warn); }
.z-seg[data-tone="danger"] .z-ring { color: var(--z-danger); }
.z-ring circle { fill: none; stroke-width: 2.4; }
.z-ring .t { stroke: var(--z-line-strong); }
.z-ring .f { stroke: currentColor; stroke-linecap: round; transition: stroke-dashoffset 500ms var(--z-ease); }
@media (hover: hover) and (pointer: fine) {
	.z-hud:hover { box-shadow: var(--z-glass-edge), 0 2px 8px -2px rgba(0, 0, 0, 0.14); }
}
.z-hudPop { position: fixed; left: 0; top: 0; width: 284px; padding: 4px 0 0; color: var(--z-text); border-radius: 16px; pointer-events: auto; transform-origin: bottom right; overflow: hidden; }
.z-hudPop .z-sec { padding: 10px 12px; }
.z-hudRow { display: grid; gap: 6px; }
.z-hudRow + .z-hudRow { margin-top: 11px; }
.z-hudRowTop { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 12px; }
.z-hudRowTop b { font-weight: 600; }
.z-hudRowTop span { font-size: 11.5px; color: var(--z-text-2); font-variant-numeric: tabular-nums; }
.z-hudNote { font-size: 11px; line-height: 1.4; color: var(--z-text-3); }
.z-hudPop .z-pFoot { padding: 8px 12px; }

/* ---------- toast: rises from the mesorange box, blur clearing as it lands ---------- */
.z-toast { position: fixed; left: 0; top: 0; display: flex; align-items: center; gap: 8px; max-width: min(440px, calc(100vw - 32px)); min-height: 34px; padding: 7px 13px 7px 10px; font-size: 12.5px; font-weight: 540; line-height: 1.35; color: var(--z-text); border-radius: 999px; box-shadow: var(--z-glass-edge), var(--z-shadow); pointer-events: auto; transition: opacity 260ms var(--z-ease), transform 260ms var(--z-ease), filter 260ms var(--z-ease); }
.z-toast[data-state="from"] { opacity: 0; transform: translateY(10px) scale(0.97); filter: blur(2px); }
.z-toast[data-state="leaving"] { opacity: 0; transform: translateY(4px) scale(0.98); transition-duration: 170ms; }
.z-toast > svg { width: 16px; height: 16px; color: var(--z-accent); }

/* ---------- banner (shared-account warning, resume offer) ---------- */
.z-banner { position: fixed; left: 0; top: 0; display: flex; align-items: center; gap: 9px; max-width: min(600px, calc(100vw - 24px)); padding: 5px 5px 5px 7px; font-size: 12.5px; line-height: 1.35; color: var(--z-text); border-radius: 16px; box-shadow: var(--z-glass-edge), var(--z-shadow); pointer-events: auto; }
.z-banner__ico { display: grid; place-items: center; flex: none; width: 26px; height: 26px; color: var(--z-warn); background: var(--z-warn-soft); border-radius: 10px; }
.z-banner__ico svg { width: 14px; height: 14px; }
.z-banner__msg { flex: 1; min-width: 0; color: var(--z-text-2); }
.z-banner .z-btn { height: 28px; border-radius: 10px; }

/* ---------- quote button ---------- */
.z-quote { position: fixed; left: 0; top: 0; display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 11px 0 9px; font-size: 12px; font-weight: 600; color: var(--z-accent-ink); background-color: var(--z-accent); background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0)); border: 0; border-radius: 999px; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 1px 2px rgba(0, 0, 0, 0.15), 0 6px 16px -6px var(--z-accent-glow); pointer-events: auto; cursor: pointer; transform-origin: bottom center; }
.z-quote svg { width: 13px; height: 13px; }
.z-quote:active { transform: scale(0.96); }
@media (hover: hover) and (pointer: fine) { .z-quote:hover { background-color: var(--z-accent-hover); } }

/* ---------- save dialog: the page softens behind it, the sheet scales up from 0.96 ---------- */
.z-overlay { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; padding: 16px; background: var(--z-overlay); -webkit-backdrop-filter: blur(6px) saturate(120%); backdrop-filter: blur(6px) saturate(120%); pointer-events: auto; transition: opacity 220ms ease; }
.z-overlay[data-state="from"], .z-overlay[data-state="leaving"] { opacity: 0; }
.z-overlay[data-state="leaving"] { transition-duration: var(--z-dur-exit); }
.z-dialog { width: 100%; max-width: 380px; padding: 18px; color: var(--z-text); border-radius: 22px; transition: transform 250ms var(--z-ease), opacity 250ms var(--z-ease); }
.z-overlay[data-state="from"] .z-dialog { transform: scale(0.96); opacity: 0; }
.z-overlay[data-state="leaving"] .z-dialog { transform: scale(0.98); opacity: 0; transition-duration: var(--z-dur-exit); }
.z-dialogTitle { display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 650; letter-spacing: -0.01em; }
.z-dialogHint { margin: 8px 0 14px; font-size: 12.5px; line-height: 1.45; color: var(--z-text-2); }
.z-dialog .z-input { height: 36px; font-size: 13.5px; }
.z-dialogActions { display: flex; justify-content: flex-end; gap: 6px; margin-top: 16px; }
.z-dialogActions .z-btn { height: 32px; min-width: 76px; }

/* ---------- accessibility fallbacks ---------- */
@media (prefers-reduced-motion: reduce) {
	.z-pop, .z-pop[data-state], .z-toast, .z-toast[data-state], .z-dialog, .z-overlay .z-dialog { transform: none !important; filter: none !important; }
	.z-fill, .z-fab__fill, .z-ring .f, .z-tabs::before { transition-duration: 1ms !important; }
	.z-chip--done svg, .z-chip--done svg path { animation: none !important; stroke-dashoffset: 0; }
	.z-seg[data-pending] .z-segText { animation: none; }
}
@media (prefers-reduced-transparency: reduce) {
	.z-glass, .z-panel, .z-hudPop, .z-hud, .z-fab, .z-toast, .z-banner, .z-dialog, .z-chip--done, .z-chip:disabled { background-color: var(--z-bg); -webkit-backdrop-filter: none; backdrop-filter: none; }
	.z-overlay { -webkit-backdrop-filter: none; backdrop-filter: none; }
}
@media (prefers-contrast: more) {
	.z-glass, .z-panel, .z-hudPop, .z-hud, .z-fab, .z-toast, .z-banner, .z-dialog { background-color: var(--z-bg); box-shadow: inset 0 0 0 1px var(--z-text-3), var(--z-shadow-sm); }
}

/* ===== Plain finish: white, black and one orange. No glows, sheens, gradient fills or shimmer. ===== */
:host, :host([data-theme="dark"]) { --z-glass-sheen: none; --z-accent-glow: transparent; }
.z-btn--primary, .z-btn--primary:hover:not(:disabled), .z-act--primary, .z-act--primary:hover { background-image: none !important; }
.z-fab__fill, .z-fab[data-tone] .z-fab__fill { filter: none !important; }
.z-fill { background: var(--z-accent) !important; }
.z-fill[data-tone="warn"] { background: var(--z-warn) !important; }
.z-fill[data-tone="danger"] { background: var(--z-danger) !important; }
.z-seg[data-pending] .z-segText { background: none !important; -webkit-text-fill-color: currentColor !important; animation: none !important; opacity: 0.7; }
.z-fab, .z-pMark, .z-dialogTitle .z-pMark { color: var(--z-text) !important; }
.z-pMark { background: var(--z-sunken) !important; }
.z-toast > svg { color: currentColor !important; }

/* ===== Quiet, built-in finish ==========================================================================
   Zen should look like part of the chat site, not an app on top of it: the site's own font,
   solid surfaces instead of frosted glass, plain words instead of rings and dots, sentence case. */
.z-ui { font-family: var(--z-site-font, var(--z-font)) !important; letter-spacing: normal; }
.z-glass, .z-panel, .z-hudPop, .z-fab, .z-toast, .z-banner, .z-dialog, .z-chip, .z-chip--done, .z-chip:disabled {
	-webkit-backdrop-filter: none !important; backdrop-filter: none !important; background-image: none !important;
}
.z-panel, .z-hudPop, .z-banner, .z-dialog { background-color: var(--z-bg) !important; box-shadow: 0 0 0 1px var(--z-line), 0 12px 32px -12px rgba(0, 0, 0, 0.22), 0 2px 6px -2px rgba(0, 0, 0, 0.08) !important; }
:host([data-theme="dark"]) .z-panel, :host([data-theme="dark"]) .z-hudPop, :host([data-theme="dark"]) .z-banner, :host([data-theme="dark"]) .z-dialog { box-shadow: 0 0 0 1px var(--z-line-strong), 0 16px 40px -12px rgba(0, 0, 0, 0.7) !important; }
.z-overlay { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }

/* status line: plain small text, no pill, no rings, no icons */
.z-hud { height: 18px !important; padding: 0 2px !important; gap: 0 !important; background: none !important; box-shadow: none !important; border-radius: 4px !important; font-size: 11.5px !important; font-weight: 400 !important; color: var(--z-text-3) !important; opacity: 1 !important; }
.z-hud:hover, .z-hud[aria-expanded="true"] { color: var(--z-text-2) !important; box-shadow: none !important; }
.z-hud:active { transform: none !important; }
.z-seg { height: 18px !important; padding: 0 !important; gap: 0 !important; margin: 0 !important; }
.z-seg + .z-seg::before { content: "·" !important; width: auto !important; height: auto !important; margin: 0 7px !important; border-radius: 0 !important; background: none !important; opacity: 0.6 !important; color: inherit; }
.z-seg svg, .z-ring { display: none !important; }
.z-seg .z-num, .z-seg .z-unit { font-family: inherit !important; font-size: inherit !important; font-weight: inherit !important; letter-spacing: normal !important; color: inherit !important; }
.z-seg .z-num { font-variant-numeric: tabular-nums; }
.z-seg[data-tone="good"], .z-seg[data-tone="good"] .z-num { color: inherit !important; }
.z-seg[data-tone="warn"], .z-seg[data-tone="warn"] .z-num { color: var(--z-warn) !important; }
.z-seg[data-tone="danger"], .z-seg[data-tone="danger"] .z-num { color: var(--z-danger) !important; font-weight: 600 !important; }

/* the Zen button: a plain small circle with the mark, no progress ring */
.z-fab__ring { display: none !important; }
.z-fab { background-color: var(--z-bg) !important; box-shadow: 0 0 0 1px var(--z-line-strong), 0 1px 3px rgba(0, 0, 0, 0.1) !important; }
.z-fab[aria-expanded="true"] { box-shadow: 0 0 0 1px var(--z-text-3), 0 1px 3px rgba(0, 0, 0, 0.1) !important; }

/* Save: plain words. Orange "Save" until saved, then a quiet grey "Saved" */
.z-chip { height: 28px !important; padding: 0 12px !important; gap: 0 !important; font-size: 12.5px !important; font-weight: 550 !important; color: var(--z-accent) !important; background-color: var(--z-bg) !important; box-shadow: 0 0 0 1px var(--z-line-strong) !important; }
.z-chip svg, .z-chip > span:first-child:not(:only-child) { display: none !important; }
.z-chip.z-chip--done { color: var(--z-text-3) !important; font-weight: 500 !important; }
.z-chip:disabled { color: var(--z-text-3) !important; opacity: 0.6; }
@media (hover: hover) and (pointer: fine) { .z-chip:hover:not(:disabled) { background-color: var(--z-sunken) !important; } }

/* panel: sentence-case labels, rows without icon tiles, actions as quiet cards */
.z-label { font-size: 12px !important; font-weight: 600 !important; letter-spacing: normal !important; text-transform: none !important; color: var(--z-text-2) !important; }
.z-itemIco { display: none !important; }
.z-item { padding: 7px 10px !important; }
.z-actIco, :host([data-theme="dark"]) .z-actIco { background: none !important; box-shadow: none !important; width: 18px !important; color: var(--z-text-2) !important; }
.z-act--primary .z-actIco, :host([data-theme="dark"]) .z-act--primary .z-actIco { color: inherit !important; }
.z-pMark { background: none !important; box-shadow: none !important; }
.z-hud[data-side="edge"] { background: var(--z-backdrop, var(--z-bg)) !important; padding: 0 6px !important; }

/* ===== Apple glass ======================================================================================
   One material for every floating surface: a light (or graphite) tint that keeps text readable over any
   page, a real backdrop blur with boosted saturation, a hairline edge, a lit top edge and soft depth.
   No colour, no glow, no gradient. Inside the glass, controls use Apple's translucent system fills. */
:host {
	--z-mat: rgba(255, 255, 255, 0.76);
	--z-mat-strong: rgba(255, 255, 255, 0.86);
	--z-mat-blur: blur(24px) saturate(185%);
	--z-mat-edge: inset 0 1px 0 rgba(255, 255, 255, 0.9), inset 0 0 0 0.5px rgba(255, 255, 255, 0.6);
	--z-mat-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.12), 0 2px 6px -2px rgba(0, 0, 0, 0.08), 0 14px 36px -10px rgba(0, 0, 0, 0.2);
	--z-fill-1: rgba(118, 118, 128, 0.08); --z-fill-2: rgba(118, 118, 128, 0.12); --z-fill-3: rgba(118, 118, 128, 0.18);
}
:host([data-theme="dark"]) {
	--z-mat: rgba(34, 34, 36, 0.74);
	--z-mat-strong: rgba(34, 34, 36, 0.86);
	--z-mat-blur: blur(24px) saturate(165%);
	--z-mat-edge: inset 0 1px 0 rgba(255, 255, 255, 0.08), inset 0 0 0 0.5px rgba(255, 255, 255, 0.06);
	--z-mat-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.14), 0 2px 8px -2px rgba(0, 0, 0, 0.5), 0 18px 44px -12px rgba(0, 0, 0, 0.7);
	--z-fill-1: rgba(118, 118, 128, 0.16); --z-fill-2: rgba(118, 118, 128, 0.24); --z-fill-3: rgba(118, 118, 128, 0.32);
}
.z-panel, .z-hudPop, .z-banner, .z-dialog, .z-toast {
	background-color: var(--z-mat) !important; background-image: none !important;
	-webkit-backdrop-filter: var(--z-mat-blur) !important; backdrop-filter: var(--z-mat-blur) !important;
	box-shadow: var(--z-mat-edge), var(--z-mat-shadow) !important;
}
.z-dialog { background-color: var(--z-mat-strong) !important; }
.z-toast { color: var(--z-text) !important; border-radius: 14px !important; }
.z-toast > svg { color: var(--z-text) !important; }
.z-fab, .z-chip, .z-chip--done {
	background-color: var(--z-mat) !important; background-image: none !important;
	-webkit-backdrop-filter: var(--z-mat-blur) !important; backdrop-filter: var(--z-mat-blur) !important;
	box-shadow: var(--z-mat-edge), 0 0 0 0.5px rgba(0, 0, 0, 0.14), 0 2px 8px -2px rgba(0, 0, 0, 0.14) !important;
}
:host([data-theme="dark"]) .z-fab, :host([data-theme="dark"]) .z-chip { box-shadow: var(--z-mat-edge), 0 0 0 0.5px rgba(255, 255, 255, 0.16), 0 2px 10px -2px rgba(0, 0, 0, 0.55) !important; }
.z-fab[aria-expanded="true"] { box-shadow: var(--z-mat-edge), 0 0 0 1.5px var(--z-text-3) !important; }
.z-overlay { background: rgba(0, 0, 0, 0.18) !important; -webkit-backdrop-filter: blur(6px) !important; backdrop-filter: blur(6px) !important; }
:host([data-theme="dark"]) .z-overlay { background: rgba(0, 0, 0, 0.45) !important; }
/* controls inside the glass: system fills instead of solid greys */
.z-tabs { background: var(--z-fill-2) !important; box-shadow: none !important; }
.z-tabs::before { background: var(--z-mat-strong) !important; box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 3px rgba(0, 0, 0, 0.12) !important; }
:host([data-theme="dark"]) .z-tabs::before { background: rgba(99, 99, 102, 0.55) !important; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08) !important; }
.z-act:not(.z-act--primary), .z-btn:not(.z-btn--primary):not(.z-btn--ghost) { background-color: var(--z-fill-1) !important; background-image: none !important; box-shadow: none !important; border-color: transparent !important; }
.z-input, .z-find .z-input { background-color: var(--z-fill-2) !important; border-color: transparent !important; box-shadow: none !important; }
.z-input:focus { background-color: var(--z-mat-strong) !important; box-shadow: 0 0 0 3px var(--z-accent-soft) !important; }
.z-item[data-active], .z-item:focus-visible { background: var(--z-fill-2) !important; }
.z-sec + .z-sec, .z-pFoot { border-color: rgba(118, 118, 128, 0.18) !important; }
@media (hover: hover) and (pointer: fine) {
	.z-act:not(.z-act--primary):hover:not(:disabled), .z-btn:not(.z-btn--primary):not(.z-btn--ghost):hover:not(:disabled) { background-color: var(--z-fill-2) !important; }
	.z-item:hover:not([aria-disabled="true"]) { background: var(--z-fill-1) !important; }
	.z-fab:hover, .z-chip:hover:not(:disabled) { background-color: var(--z-mat-strong) !important; }
}
/* When the browser can't blur, or the user asked for less transparency: solid surfaces, same look. */
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
	:host { --z-mat: #ffffff; --z-mat-strong: #ffffff; }
	:host([data-theme="dark"]) { --z-mat: #222224; --z-mat-strong: #222224; }
}
@media (prefers-reduced-transparency: reduce) {
	:host { --z-mat: #ffffff; --z-mat-strong: #ffffff; }
	:host([data-theme="dark"]) { --z-mat: #222224; --z-mat-strong: #222224; }
}

/* ===== Fixes from the UI audit ===== */
.z-pBody { overflow-x: hidden !important; }
.z-diag { grid-template-columns: minmax(0, 1fr) !important; }
.z-diagRow { min-width: 0; }
.z-diagVal { flex: 0 1 auto !important; min-width: 0; max-width: 60% !important; }
/* status dots: green = fine, red = a problem, grey = not yet / not needed (never the accent colour) */
.z-diagRow[data-ok="yes"] .z-diagDot { background: #34c759 !important; box-shadow: 0 0 0 3px rgba(52, 199, 89, 0.16) !important; }
:host([data-theme="dark"]) .z-diagRow[data-ok="yes"] .z-diagDot { background: #30d158 !important; }
.z-diagRow[data-ok="no"] .z-diagDot { background: #ff3b30 !important; box-shadow: 0 0 0 3px rgba(255, 59, 48, 0.14) !important; }
:host([data-theme="dark"]) .z-diagRow[data-ok="no"] .z-diagDot { background: #ff453a !important; }
.z-diagRow[data-ok="no"] .z-diagVal { color: #d70015 !important; }
:host([data-theme="dark"]) .z-diagRow[data-ok="no"] .z-diagVal { color: #ff6961 !important; }
/* "where to find it" in the Guide: quiet text, not orange */
.z-where, :host(:not([data-theme="dark"])) .z-where { color: var(--z-text-3) !important; font-weight: 500 !important; }
`;
})();
