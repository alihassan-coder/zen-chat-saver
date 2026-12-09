(() => {
	'use strict';

	// Puts text into the site's message box without sending anything. The boxes are rich editors
	// (ProseMirror) that keep their own state, so plain DOM edits get ignored: we go through the same
	// events a user would cause (paste / typing), check the text really arrived, and fall back to the
	// clipboard if the site refuses. Nothing is ever sent for the user.
	const CC = (globalThis.Zen = globalThis.Zen || {});

	const probe = (text) => text.replace(/\s+/g, ' ').trim().slice(0, 24); // what we look for to confirm it landed
	const boxText = (box) => (typeof box.value === 'string' ? box.value : box.innerText || box.textContent || '').replace(/\s+/g, ' ');
	const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));

	function caretToEnd(box) {
		box.focus();
		if (typeof box.setSelectionRange === 'function') {
			box.setSelectionRange(box.value.length, box.value.length);
			return;
		}
		const sel = getSelection();
		const range = document.createRange();
		range.selectNodeContents(box);
		range.collapse(false);
		sel.removeAllRanges();
		sel.addRange(range);
	}

	function viaPaste(box, text) {
		const data = new DataTransfer();
		data.setData('text/plain', text);
		return !box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); // true when the editor handled it
	}

	function viaTyping(box, text) {
		return document.execCommand('insertText', false, text);
	}

	async function copy(text) {
		try {
			await navigator.clipboard.writeText(text);
			return true;
		} catch {
			return false;
		}
	}

	/**
	 * Insert `text` at the end of the message box.
	 * Returns 'inserted', 'copied' (the box refused; text is on the clipboard) or 'failed'.
	 */
	async function into(text) {
		text = String(text || '');
		if (!text) return 'failed';
		if (text.length > 100000) return (await copy(text)) ? 'copied' : 'failed'; // too big for the editor; paste it yourself
		const box = CC.layer.composer();
		if (box) {
			const need = probe(text);
			const methods = /\n/.test(text) || text.length > 400 ? [viaPaste, viaTyping] : [viaTyping, viaPaste];
			for (const method of methods) {
				caretToEnd(box);
				const before = boxText(box);
				try {
					method(box, text);
				} catch {
					continue;
				}
				await settle();
				const after = boxText(box);
				if (after !== before && after.includes(need)) return 'inserted';
			}
			if (typeof box.value === 'string') {
				const end = box.value.length;
				const sep = end && !/\s$/.test(box.value) ? '\n\n' : '';
				if (await replaceInField(box, end, end, sep + text)) return 'inserted';
			}
		}
		return (await copy(text)) ? 'copied' : 'failed';
	}

	/**
	 * Replace the text covered by `range` with `text`, as if the user had selected it and typed over it.
	 * Returns true only if the box now shows the new text and no longer shows `old`.
	 */
	async function replaceRange(box, range, text, old) {
		const need = probe(text);
		const methods = /\n/.test(text) || text.length > 400 ? [viaPaste, viaTyping] : [viaTyping, viaPaste];
		for (const method of methods) {
			box.focus();
			const sel = getSelection();
			sel.removeAllRanges();
			sel.addRange(range);
			try {
				method(box, text);
			} catch {
				continue;
			}
			await settle();
			const after = boxText(box);
			if (!after.includes(old) && after.includes(need)) return true;
			if (after.includes(old) === false) return false; // the placeholder is gone but the text is not there: do not try again blindly
		}
		return false;
	}

	/**
	 * Replace characters start..end of a plain <textarea>/<input> with `text`, the way typing would, so the
	 * site's framework sees the change. Returns true when the field now holds the new text.
	 */
	async function replaceInField(field, start, end, text) {
		const before = field.value;
		const want = before.slice(0, start) + text + before.slice(end);
		field.focus();
		try {
			field.setSelectionRange(start, end);
			document.execCommand('insertText', false, text);
		} catch {
			/* fall through to the setter */
		}
		await settle();
		if (field.value === want) return true;
		// Some fields ignore execCommand: set the value through the native setter and announce it, which
		// React, Vue and plain listeners all pick up.
		const proto = Object.getPrototypeOf(field);
		const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
		if (!setter) return false;
		setter.call(field, want);
		field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
		field.setSelectionRange(start + text.length, start + text.length);
		await settle();
		return field.value === want;
	}

	/** Insert and tell the user what happened, in plain words. */
	async function intoWithToast(text, label) {
		const result = await into(text);
		if (result === 'inserted') CC.toast(label ? `Added to your message: ${label}` : 'Added to your message');
		else if (result === 'copied') CC.toast('The site blocked typing for us, so it is copied. Press Ctrl+V in the message box.', 6000);
		else CC.toast('Could not add it. Try again, or copy it from the library.');
		return result;
	}

	CC.insert = { into, intoWithToast, replaceRange, replaceInField };
})();
