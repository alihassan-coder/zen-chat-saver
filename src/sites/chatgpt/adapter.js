(() => {
	'use strict';

	// Everything specific to chatgpt.com that the shared UI needs (the site adapter interface, see README).
	const CC = (globalThis.Zen = globalThis.Zen || {});

	// Citation / entity markers ChatGPT embeds in text as private-use characters.
	const MARKERS = /[^]*/g;
	const HIDDEN_TYPES = new Set(['thoughts', 'reasoning_recap', 'model_editable_context', 'user_editable_context', 'system_error']);

	/** Visible branch of the message tree, oldest first. */
	function trunkOf(data) {
		const mapping = data?.mapping;
		if (!mapping || typeof mapping !== 'object') return [];
		const out = [];
		const seen = new Set();
		for (let id = data.current_node; id && mapping[id] && !seen.has(id); id = mapping[id].parent) {
			seen.add(id);
			out.push(mapping[id].message);
		}
		return out.reverse().filter(Boolean);
	}

	function isVisible(m) {
		const role = m.author?.role;
		if (role !== 'user' && role !== 'assistant') return false;
		if (m.metadata?.is_visually_hidden_from_conversation) return false;
		if (HIDDEN_TYPES.has(m.content?.content_type)) return false;
		return role === 'user' || !m.recipient || m.recipient === 'all'; // skip tool calls
	}

	function textOf(m) {
		const c = m.content || {};
		if (c.content_type === 'code' && typeof c.text === 'string') return `\`\`\`${c.language && c.language !== 'unknown' ? c.language : ''}\n${c.text}\n\`\`\``;
		const parts = (Array.isArray(c.parts) ? c.parts : []).filter((p) => typeof p === 'string');
		return (parts.length ? parts.join('\n\n') : typeof c.text === 'string' ? c.text : '').replace(MARKERS, '').trim();
	}

	function filesOf(m) {
		const names = [];
		for (const a of Array.isArray(m.metadata?.attachments) ? m.metadata.attachments : []) {
			if (a?.name && !names.includes(a.name)) names.push(a.name);
		}
		return names;
	}

	/** Raw conversation -> { id, title, model, temporary, messages: [{ role, text, at, files, model? }] } */
	function parseChat(data) {
		const id = data?.conversation_id || data?.id;
		if (!id || !data.mapping) return null;
		const messages = trunkOf(data)
			.filter(isVisible)
			.map((m) => ({
				role: m.author.role,
				text: textOf(m),
				at: typeof m.create_time === 'number' ? Math.round(m.create_time * 1000) : null,
				files: filesOf(m),
				...(m.author.role === 'assistant' && m.metadata?.model_slug ? { model: m.metadata.model_slug } : {})
			}))
			.filter((m) => m.text || m.files.length);
		const firstUser = messages.find((m) => m.role === 'user');
		const fallback = (firstUser?.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
		const lastModel = [...messages].reverse().find((m) => m.model)?.model || null;
		return {
			id,
			orgId: null,
			url: `https://chatgpt.com/c/${id}`,
			site: 'chatgpt',
			title: (data.title || '').trim() || fallback || 'Temporary chat',
			model: lastModel,
			temporary: !!(data.is_temporary || data.is_temporary_chat),
			messages
		};
	}

	function metrics(data) {
		const chat = parseChat(data);
		if (!chat) return { tokens: 0, count: 0, model: null, cachedUntil: null };
		const tokens = CC.tokens.countMessages(chat.messages.map((m, i) => ({ id: `${chat.id}:${i}`, text: m.text })));
		return { tokens, count: chat.messages.length, model: chat.model, cachedUntil: null }; // no cache timer on ChatGPT
	}

	/**
	 * The conversation as it is drawn on the page, oldest first: the last resort when neither the site's
	 * data nor the stream gave Zen the chat. Only the outermost match counts, so a message is never read twice.
	 */
	function scrapeFrom(selectors, roleOf) {
		const nodes = [...document.querySelectorAll(selectors.join(', '))].filter((n) => !n.parentElement?.closest(selectors.join(', ')));
		const messages = [];
		for (const n of nodes) {
			const text = (n.innerText || n.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
			if (text) messages.push({ role: roleOf(n), text, at: null, files: [] });
		}
		return messages;
	}

	function scrapeChat() {
		const messages = scrapeFrom(['[data-message-author-role="user"]', '[data-message-author-role="assistant"]'], (n) => (n.getAttribute('data-message-author-role') === 'user' ? 'user' : 'assistant'));
		return messages.length ? { messages } : null;
	}

	CC.site = {
		id: 'chatgpt',
		name: 'ChatGPT',
		speaker: 'ChatGPT',
		temporaryName: 'temporary',
		defaultTitle: 'Temporary chat',
		privateChatPath: '/?temporary-chat=true', // where the "start a private chat" button goes
		refreshAfterGeneration: true, // ChatGPT's page does not re-read the chat once a reply ends
		isNewChatPage: (path) => path === '/' || path === '', // where a fresh chat starts (not /gpts, /library, ...)
		conversationIdFromPath: (path) => path.match(/\/c\/([0-9a-f-]{8,})/i)?.[1] || null,
		isTemporary: () => /[?&]temporary-chat=true/i.test(location.search),
		composer: () => document.querySelector('#prompt-textarea') || document.querySelector('div.ProseMirror[contenteditable="true"]'),
		// Context windows differ by plan and model and change often; this is an estimate for the meter.
		contextLimit: () => 128000,
		noteOrg() {},
		parseChat,
		scrapeChat,
		metrics,
		chatUrl: (id) => `https://chatgpt.com/c/${id}`,
		fetchConversation: (conversationId) => CC.bridge.request('conversation', { conversationId }, { timeoutMs: 20000 })
	};
})();
