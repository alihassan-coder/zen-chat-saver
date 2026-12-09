// Small, safe Markdown -> HTML renderer for saved chats.
// All text is HTML-escaped first; only a fixed set of tags is ever produced.
(() => {
	'use strict';

	const CC = (globalThis.Zen = globalThis.Zen || {});

	const esc = (s) =>
		s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

	function safeUrl(url) {
		const u = url.trim().replace(/&amp;/g, '&');
		return /^(https?:|mailto:)/i.test(u) ? esc(u) : null;
	}

	// `s` is already HTML-escaped. Code spans and links are stashed behind placeholders so the emphasis
	// rules can never rewrite the inside of an <a href> or <code>.
	function format(s, stash) {
		s = s.replace(/`([^`\n]+)`/g, (_, c) => {
			stash.push(`<code>${c}</code>`);
			return `\u0000${stash.length - 1}\u0000`;
		});
		s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (m, text, url) => {
			const href = safeUrl(url);
			if (!href) return m;
			stash.push(`<a href="${href}" target="_blank" rel="noopener noreferrer">${format(text, stash)}</a>`);
			return `\u0000${stash.length - 1}\u0000`;
		});
		return s
			.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
			.replace(/(^|[^\w])__([^_\n]+)__(?!\w)/g, '$1<strong>$2</strong>')
			.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
			.replace(/(^|[^_\w])_([^_\n]+)_(?![_\w])/g, '$1<em>$2</em>')
			.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
	}

	function inline(raw) {
		const stash = [];
		let out = format(esc(raw), stash);
		for (let pass = 0; pass < 4 && /\u0000\d+\u0000/.test(out); pass++) out = out.replace(/\u0000(\d+)\u0000/g, (_, i) => stash[+i]);
		return out;
	}

	const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l) && l.includes('-');
	const splitRow = (l) =>
		l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
	const listMatch = (l) => l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);

	function renderList(lines, start) {
		const first = listMatch(lines[start]);
		const baseIndent = first[1].length;
		const ordered = /\d/.test(first[2]);
		const tag = ordered ? 'ol' : 'ul';
		let html = `<${tag}>`;
		let i = start;
		while (i < lines.length) {
			const m = listMatch(lines[i]);
			if (!m || m[1].length < baseIndent) break;
			if (m[1].length > baseIndent) {
				const [sub, next] = renderList(lines, i);
				html = html.replace(/<\/li>$/, `${sub}</li>`);
				i = next;
				continue;
			}
			html += `<li>${inline(m[3])}</li>`;
			i++;
		}
		return [`${html}</${tag}>`, i];
	}

	function render(src) {
		// U+2028 / U+2029 are line breaks to JavaScript's regexes but not to split('\n'); treat them as ordinary newlines.
		const lines = String(src || '').replace(/\r\n?|\u2028|\u2029/g, '\n').split('\n');
		const out = [];
		let i = 0;

		while (i < lines.length) {
			const line = lines[i];

			const fence = line.match(/^\s*(```|~~~)\s*([\w+#.-]*)/);
			if (fence) {
				const buf = [];
				i++;
				while (i < lines.length && !lines[i].trim().startsWith(fence[1])) buf.push(lines[i++]);
				i++;
				const lang = fence[2] ? `<span class="md-lang">${esc(fence[2])}</span>` : '';
				out.push(`<div class="md-code">${lang}<button type="button" class="md-copy">Copy</button><pre><code>${esc(buf.join('\n'))}</code></pre></div>`);
				continue;
			}

			if (!line.trim()) {
				i++;
				continue;
			}

			const h = line.match(/^(#{1,6})\s+(.*?)\s*#*$/);
			if (h) {
				const level = Math.min(6, h[1].length + 1); // keep the page title the only h1
				out.push(`<h${level}>${inline(h[2])}</h${level}>`);
				i++;
				continue;
			}

			if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
				out.push('<hr>');
				i++;
				continue;
			}

			if (/^\s*>/.test(line)) {
				const buf = [];
				while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
				out.push(`<blockquote>${render(buf.join('\n'))}</blockquote>`);
				continue;
			}

			if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
				const head = splitRow(line);
				i += 2;
				const rows = [];
				while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(splitRow(lines[i++]));
				out.push(
					`<div class="md-table"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows
						.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`)
						.join('')}</tbody></table></div>`
				);
				continue;
			}

			if (listMatch(line)) {
				const [html, next] = renderList(lines, i);
				out.push(html);
				i = next;
				continue;
			}

			const buf = [];
			while (
				i < lines.length &&
				lines[i].trim() &&
				!/^\s*(```|~~~|#{1,6}\s|>)/.test(lines[i]) &&
				!listMatch(lines[i])
			) {
				buf.push(lines[i++]);
			}
			if (!buf.length) buf.push(lines[i++]); // always make progress, whatever the line looks like
			out.push(`<p>${buf.map(inline).join('<br>')}</p>`);
		}
		return out.join('');
	}

	CC.markdown = { render };
	if (typeof module !== 'undefined') module.exports = CC.markdown;
})();
