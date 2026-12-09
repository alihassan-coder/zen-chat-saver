(() => {
	'use strict';

	// Builds the text Zen puts into the message box: quotes, the last answer, code, transcripts and
	// prompts. Pure functions over saved/parsed chats ({ title, messages: [{ role, text }] }), so they
	// work the same on every site and are easy to test. Inserting the text is content/insert.js.
	const CC = (globalThis.Zen = globalThis.Zen || {});

	const HANDOFF_PROMPT =
		'This conversation is getting long. Write a compact handoff summary I can paste into a brand-new chat so you can continue seamlessly. ' +
		'Include: the goal, decisions made and why, key facts and constraints, open questions, next steps, and anything (code, wording, numbers) that must be kept verbatim. ' +
		'Use clear markdown headings and keep it under 400 words.';

	const SUMMARY_PROMPT = 'Summarise this conversation in a few bullet points: what we decided, what is still open, and the next step.';

	const you = (m) => (m.role === 'user' ? 'You' : null);

	/** Markdown quote block for selected text, ready to type a reply under. */
	function quote(text) {
		const body = String(text || '').trim();
		if (!body) return '';
		return `${body.split(/\r?\n/).map((l) => `> ${l}`.trimEnd()).join('\n')}\n\n`;
	}

	/** Newest message with this role ('user' | 'assistant'), or null. */
	function lastMessage(chat, role) {
		const list = chat?.messages || [];
		for (let i = list.length - 1; i >= 0; i--) if (list[i].role === role && list[i].text) return list[i];
		return null;
	}

	/** Contents of every fenced code block in a text. */
	function codeBlocks(text) {
		const out = [];
		for (const m of String(text || '').matchAll(/(```|~~~)[^\n]*\n([\s\S]*?)\1/g)) out.push(m[2].replace(/\n$/, ''));
		return out;
	}

	const MAX_CHARS = 60000; // keeps what we insert well under what the message boxes handle

	/** "You: ...\n\nName: ..." for the given messages; if too long, the oldest messages are dropped. */
	function transcript(messages, assistantName = 'Assistant', maxChars = MAX_CHARS) {
		const lines = messages.filter((m) => m && m.text).map((m) => `${you(m) || assistantName}: ${m.text}`);
		let total = 0;
		let from = lines.length;
		while (from > 0 && total + lines[from - 1].length + 2 <= maxChars) total += lines[--from].length + 2;
		if (from === lines.length && lines.length) from = lines.length - 1; // always keep at least the newest message
		const kept = lines.slice(from).map((l) => (l.length > maxChars ? `${l.slice(0, maxChars)} [trimmed]` : l));
		return (from > 0 ? '[earlier messages trimmed]\n\n' : '') + kept.join('\n\n');
	}

	/** The last `n` messages as a transcript (all of them when n is 0 or larger than the chat). */
	function lastN(chat, n, assistantName) {
		const list = chat?.messages || [];
		return transcript(n > 0 ? list.slice(-n) : list, assistantName);
	}

	/** A prompt that lets a fresh chat pick up after the first `count` messages of a saved chat. */
	function continuePrompt(chat, count, assistantName) {
		const list = (chat?.messages || []).slice(0, count ?? undefined);
		return [
			'Below is a transcript of an earlier conversation we had. Read it, then continue from where it stopped.',
			'Do not summarise it back to me; reply only with "Ready." and wait for my next message.',
			'',
			`<transcript title="${String(chat?.title || 'Earlier chat').replace(/"/g, "'")}">`,
			transcript(list, assistantName),
			'</transcript>'
		].join('\n\n');
	}

	/** Context for a question about a saved chat, e.g. "using the notes below, ...". */
	function referencePrompt(chat, assistantName, count = 0) {
		return `Here is an earlier conversation for reference:\n\n<reference title="${String(chat?.title || 'Earlier chat').replace(/"/g, "'")}">\n${lastN(chat, count, assistantName)}\n</reference>\n\nUsing it as background, `;
	}

	/** Fill in {{date}} and any {{variables}} you give values for; unknown variables are left as written. */
	function expandSnippet(body, values = {}) {
		return String(body || '')
			.replace(/\{\{\s*date\s*\}\}/gi, new Date().toLocaleDateString(undefined, { dateStyle: 'long' }))
			.replace(/\{\{\s*([\w -]+?)\s*\}\}/g, (m, name) => (Object.prototype.hasOwnProperty.call(values, name) ? values[name] : m));
	}

	/** Names a snippet asks you to fill in (everything except {{date}}). */
	function variablesOf(body) {
		const names = [];
		for (const m of String(body || '').matchAll(/\{\{\s*([\w -]+?)\s*\}\}/g)) {
			if (m[1].toLowerCase() !== 'date' && !names.includes(m[1])) names.push(m[1]);
		}
		return names;
	}

	/** First `{{code}}` in `text` whose code is in `codes` (a Set of lower-case codes): { start, end, code } or null. */
	function findCode(text, codes) {
		for (const m of String(text || '').matchAll(/\{\{\s*([\w-]+)\s*\}\}/g)) {
			const code = m[1].toLowerCase();
			if (codes.has(code)) return { start: m.index, end: m.index + m[0].length, code };
		}
		return null;
	}

	CC.compose = { expandSnippet, variablesOf, findCode, HANDOFF_PROMPT, SUMMARY_PROMPT, quote, lastMessage, codeBlocks, transcript, lastN, continuePrompt, referencePrompt };
})();
