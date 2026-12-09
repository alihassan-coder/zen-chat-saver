(() => {
	'use strict';

	// Passcode lock for the library, popup and panel. This is a UI gate for a shared computer:
	// the passcode is stored only as a salted PBKDF2 hash, but saved chats themselves are NOT
	// encrypted, so it does not protect against someone reading the browser profile's files.
	const CC = (globalThis.Zen = globalThis.Zen || {});

	const KEY = 'cc_lock'; // { salt, hash, iterations, autoLockMin }
	const UNLOCK_KEY = 'cc_unlocked_until'; // sessionStorage: ms timestamp, per tab
	const ITERATIONS = 150000;

	const api = globalThis.browser || globalThis.chrome || null;
	const area = api?.storage?.local || null;
	const usesPromises = !!globalThis.browser?.storage?.local;

	function call(method, arg) {
		if (!area) return Promise.resolve({});
		if (usesPromises) return area[method](arg);
		return new Promise((resolve, reject) => {
			area[method](arg, (res) => {
				const err = globalThis.chrome?.runtime?.lastError;
				if (err) reject(new Error(err.message));
				else resolve(res);
			});
		});
	}

	const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
	const fromHex = (hex) => new Uint8Array(hex.match(/../g).map((h) => parseInt(h, 16)));

	async function derive(passcode, saltHex, iterations) {
		const subtle = globalThis.crypto.subtle;
		const key = await subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveBits']);
		return toHex(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations }, key, 256));
	}

	// Constant-time comparison so timing does not leak how many characters matched.
	function same(a, b) {
		if (a.length !== b.length) return false;
		let diff = 0;
		for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
		return diff === 0;
	}

	async function config() {
		const c = (await call('get', KEY))?.[KEY];
		return c && c.hash && c.salt ? c : null;
	}

	async function isEnabled() {
		return !!(await config());
	}

	async function verify(passcode) {
		const c = await config();
		if (!c) return true;
		return same(await derive(String(passcode), c.salt, c.iterations), c.hash);
	}

	async function enable(passcode, autoLockMin = 10) {
		passcode = String(passcode);
		if (passcode.length < 4) throw new Error('Use at least 4 characters');
		const salt = toHex(globalThis.crypto.getRandomValues(new Uint8Array(16)));
		const iterations = CC.lock?.iterations || ITERATIONS; // tests lower this so headless virtual time is not outrun by real crypto work
		await call('set', { [KEY]: { salt, iterations, hash: await derive(passcode, salt, iterations), autoLockMin: Number(autoLockMin) || 10 } });
		markUnlocked(autoLockMin);
	}

	/** Remove the lock; requires the current passcode. */
	async function disable(passcode) {
		if (!(await verify(passcode))) return false;
		await call('remove', KEY);
		clearUnlocked();
		return true;
	}

	/** Change the idle timeout. Allowed while this tab is unlocked, or with the passcode. */
	async function setAutoLock(minutes, passcode) {
		const c = await config();
		if (!c || !(isUnlockedNow() || (await verify(passcode)))) return false;
		await call('set', { [KEY]: { ...c, autoLockMin: Number(minutes) || 10 } });
		return true;
	}

	// Unlocked state is per tab (sessionStorage), so closing the tab locks again.
	function store() {
		try {
			return globalThis.sessionStorage || null;
		} catch {
			return null;
		}
	}
	function markUnlocked(minutes = 10) {
		try {
			store()?.setItem(UNLOCK_KEY, String(Date.now() + (Number(minutes) || 10) * 60000));
		} catch {
			/* storage blocked: the page just asks again */
		}
	}
	function clearUnlocked() {
		try {
			store()?.removeItem(UNLOCK_KEY);
		} catch {
			/* ignore */
		}
	}
	function isUnlockedNow() {
		try {
			return Number(store()?.getItem(UNLOCK_KEY) || 0) > Date.now();
		} catch {
			return false;
		}
	}

	/** True when the lock is off, or this tab was unlocked recently. */
	async function isOpen() {
		return !(await isEnabled()) || isUnlockedNow();
	}

	async function unlock(passcode) {
		const c = await config();
		if (!c) return true;
		if (!(await verify(passcode))) return false;
		markUnlocked(c.autoLockMin);
		return true;
	}

	/** Keep the session alive while the user is active; call from input events. */
	async function touch() {
		const c = await config();
		if (c && isUnlockedNow()) markUnlocked(c.autoLockMin);
	}

	async function autoLockMinutes() {
		return (await config())?.autoLockMin || 10;
	}

	CC.lock = { iterations: 0, autoLockMinutes, isEnabled, isOpen, enable, disable, unlock, verify, setAutoLock, touch, lockNow: clearUnlocked, KEY };
})();
