(() => {
	'use strict';

	// Everything specific to claude.ai that the shared UI needs (the site adapter interface:
	// see docs in README). Data in/out is normalised so nothing outside sites/ knows Claude's schema.
	const CC = (globalThis.Zen = globalThis.Zen || {});
	const ROOT_MESSAGE_ID = '00000000-0000-4000-8000-000000000000';

	let orgId = null;
	const getOrgIdFromCookie = () => {
		try {
			return document.cookie.split('; ').find((r) => r.startsWith('lastActiveOrg='))?.split('=')[1] || null;
		} catch {
			return null;
		}
	};
	const org = () => orgId || getOrgIdFromCookie();

	/** The visible branch of a conversation, oldest first. */
	function trunkOf(data) {
		const messages = Array.isArray(data?.chat_messages) ? data.chat_messages : [];
		const leaf = data?.current_leaf_message_uuid;
		if (!leaf) return messages;
		const byId = new Map(messages.map((m) => [m.uuid, m]));
		const trunk = [];
		let id = leaf;
		while (id && id !== ROOT_MESSAGE_ID) {
			const msg = byId.get(id);
			if (!msg) break;
			trunk.push(msg);
			id = msg.parent_message_uuid;
		}
		return trunk.length ? trunk.reverse() : messages;
	}

	function messageText(msg) {
		const parts = [];
		for (const item of Array.isArray(msg.content) ? msg.content : []) {
			if (item?.type === 'text' && typeof item.text === 'string') {
				parts.push(item.text);
			} else if (item?.type === 'tool_use' && item.name === 'artifacts' && typeof item.input?.content === 'string') {
				// Artifacts hold the actual deliverable (code, documents) - keep them.
				const title = item.input.title ? `**${item.input.title}**\n\n` : '';
				parts.push(`${title}\`\`\`${item.input.language || ''}\n${item.input.content}\n\`\`\``);
			}
		}
		const text = parts.join('\n\n').trim();
		return text || (typeof msg.text === 'string' ? msg.text.trim() : '');
	}

	function fileNames(msg) {
		const names = [];
		for (const list of [msg.attachments, msg.files, msg.files_v2]) {
			if (!Array.isArray(list)) continue;
			for (const f of list) {
				const n = f?.file_name || f?.name;
				if (n && !names.includes(n)) names.push(n);
			}
		}
		return names;
	}

	/** Raw conversation -> { id, title, model, temporary, messages: [{ role, text, at, files }] } */
	function parseChat(data) {
		if (!data?.uuid || !Array.isArray(data.chat_messages)) return null;
		const messages = trunkOf(data)
			.filter((m) => m && (m.sender === 'human' || m.sender === 'assistant'))
			.map((m) => ({
				role: m.sender === 'human' ? 'user' : 'assistant',
				text: messageText(m),
				at: m.created_at ? Date.parse(m.created_at) || null : null,
				files: fileNames(m)
			}))
			.filter((m) => m.text || m.files.length);
		const firstUser = messages.find((m) => m.role === 'user');
		const fallback = (firstUser?.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
		return {
			id: data.uuid,
			orgId: orgId || null,
			url: `https://claude.ai/chat/${data.uuid}`,
			site: 'claude',
			title: (data.name || '').trim() || fallback || 'Incognito chat',
			model: data.model || null,
			temporary: !!data.is_temporary,
			messages
		};
	}

	// ---- token metrics (what the header and panel show) ----
	function countableText(msg) {
		const parts = [];
		for (const item of Array.isArray(msg?.content) ? msg.content : []) {
			if (!item || typeof item.type !== 'string') continue;
			if (['thinking', 'redacted_thinking', 'image', 'document'].includes(item.type)) continue;
			if (item.type === 'text' && typeof item.text === 'string') parts.push(item.text);
			else if (item.type === 'tool_use') parts.push(JSON.stringify({ name: item.name, input: item.input }));
			else if (item.type === 'tool_result') parts.push(JSON.stringify({ content: item.content }));
			else if (typeof item.text === 'string') parts.push(item.text);
		}
		for (const a of Array.isArray(msg?.attachments) ? msg.attachments : []) {
			if (typeof a?.extracted_content === 'string') parts.push(a.extracted_content);
		}
		return parts.join('\n');
	}

	function metrics(data) {
		const trunk = trunkOf(data);
		let lastAssistantMs = null;
		for (const m of trunk) {
			if (m?.sender === 'assistant' && m.created_at) lastAssistantMs = Math.max(lastAssistantMs || 0, Date.parse(m.created_at) || 0);
		}
		const tokens = CC.tokens.countMessages(trunk.map((m) => ({ id: m.uuid, text: countableText(m) })));
		return {
			tokens,
			count: trunk.length,
			model: data?.model || null,
			cachedUntil: lastAssistantMs ? lastAssistantMs + CC.CONST.CACHE_WINDOW_MS : null
		};
	}

	// ---- page detection ----
	let label = null;
	let scannedAt = 0;
	function findIncognitoLabel() {
		if (label?.isConnected && /^Incognito( chat)?$/.test(label.textContent.trim())) return label;
		// Scanning every element is costly; in a normal chat the answer stays "no", so look again only every 2 seconds.
		if (Date.now() - scannedAt < 2000) return null;
		scannedAt = Date.now();
		for (const n of document.querySelectorAll('span, div, p, h1, h2, h3')) {
			if (n.childElementCount > 2) continue;
			const t = n.textContent?.trim();
			if (t === 'Incognito chat' || t === 'Incognito') return (label = n);
		}
		return (label = null);
	}

	CC.site = {
		id: 'claude',
		name: 'Claude',
		speaker: 'Claude',
		temporaryName: 'incognito',
		defaultTitle: 'Incognito chat',
		privateChatPath: '/new?incognito', // where the "start a private chat" button goes
		fetchOnNavigate: true, // the page does not always re-send the conversation after a branch switch
		isNewChatPage: (path) => /^\/(new)?\/?$/.test(path), // where a fresh chat starts (not /recents, /projects, ...)
		conversationIdFromPath: (path) => path.match(/\/chat\/([^/?]+)/)?.[1] || null,
		isTemporary: () => /[?&]incognito/i.test(location.search) || !!findIncognitoLabel(),
		composer: () =>
			document.querySelector('[data-testid="chat-input"]') ||
			document.querySelector('div.ProseMirror[contenteditable="true"]') ||
			document.querySelector('div[contenteditable="true"][role="textbox"]'),
		contextLimit: () => CC.CONST.CONTEXT_LIMIT_TOKENS,
		noteOrg: (id) => {
			if (id && typeof id === 'string') orgId = id;
		},
		org,
		parseChat,
		metrics,
		chatUrl: (id) => `https://claude.ai/chat/${id}`,
		fetchConversation: (conversationId) => {
			const o = org();
			if (!o) return Promise.reject(new Error('Could not find your organisation id'));
			return CC.bridge.request('conversation', { orgId: o, conversationId }, { timeoutMs: 20000 });
		}
	};
})();
