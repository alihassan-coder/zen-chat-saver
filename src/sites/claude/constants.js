(() => {
	'use strict';

	const CC = (globalThis.Zen = globalThis.Zen || {});

	CC.CONST = Object.freeze({
		CACHE_WINDOW_MS: 5 * 60 * 1000,
		CONTEXT_LIMIT_TOKENS: 200000
	});

})();
