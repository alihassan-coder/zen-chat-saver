(() => {
	'use strict';

	// Site-agnostic token counting. The bundled o200k_base tokenizer is an estimate
	// (exact for recent OpenAI models, approximate for Claude).
	const CC = (globalThis.Zen = globalThis.Zen || {});

	function countText(text) {
		const t = globalThis.GPTTokenizer_o200k_base;
		if (!text || !t?.countTokens) return 0;
		try {
			return t.countTokens(text);
		} catch {
			return 0;
		}
	}

	// Cheap content fingerprint so unchanged messages are not re-tokenized on every refresh.
	function fingerprint(text) {
		let h = 2166136261;
		for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
		return `${text.length}:${h >>> 0}`;
	}

	const cache = new Map(); // message id -> { fp, tokens }

	/** Total tokens for [{ id, text }]. Forgets messages that are no longer in the list. */
	function countMessages(items) {
		const keep = new Set();
		let total = 0;
		for (const { id, text } of items) {
			if (!text) continue;
			const fp = fingerprint(text);
			const hit = id ? cache.get(id) : null;
			let tokens;
			if (hit && hit.fp === fp) tokens = hit.tokens;
			else {
				tokens = countText(text);
				if (id) cache.set(id, { fp, tokens });
			}
			if (id) keep.add(id);
			total += tokens;
		}
		for (const id of cache.keys()) if (!keep.has(id)) cache.delete(id);
		return total;
	}

	CC.tokens = { countText, countMessages };
})();
