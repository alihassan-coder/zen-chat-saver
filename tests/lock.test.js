const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

function load() {
	const mem = {};
	const session = new Map();
	const local = {
		get(k, cb) { cb(Object.fromEntries([].concat(k).filter((x) => x in mem).map((x) => [x, structuredClone(mem[x])]))); },
		set(o, cb) { for (const [k, v] of Object.entries(o)) mem[k] = structuredClone(v); cb?.(); },
		remove(k, cb) { [].concat(k).forEach((x) => delete mem[x]); cb?.(); }
	};
	const ctx = {
		console, structuredClone, TextEncoder, Date,
		crypto: globalThis.crypto,
		chrome: { storage: { local }, runtime: {} },
		sessionStorage: { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => session.set(k, v), removeItem: (k) => session.delete(k) }
	};
	ctx.globalThis = ctx;
	vm.createContext(ctx);
	vm.runInContext(read('src/core/lock.js'), ctx);
	return { lock: ctx.Zen.lock, mem, session };
}

test('lock: off by default, open when disabled', async () => {
	const { lock } = load();
	assert.equal(await lock.isEnabled(), false);
	assert.equal(await lock.isOpen(), true);
	assert.equal(await lock.verify('anything'), true);
});

test('lock: stores only a salted hash, never the passcode', async () => {
	const { lock, mem } = load();
	await lock.enable('correct horse', 5);
	const raw = JSON.stringify(mem);
	assert.ok(!raw.includes('correct horse'));
	assert.match(mem[lock.KEY].hash, /^[0-9a-f]{64}$/);
	assert.match(mem[lock.KEY].salt, /^[0-9a-f]{32}$/);
});

test('lock: right passcode unlocks, wrong one does not, and locking again works', async () => {
	const { lock, session } = load();
	await lock.enable('s3cret!', 5);
	assert.equal(await lock.isOpen(), true, 'enabling unlocks this tab');
	lock.lockNow();
	assert.equal(await lock.isOpen(), false);
	assert.equal(await lock.unlock('wrong'), false);
	assert.equal(await lock.isOpen(), false);
	assert.equal(await lock.unlock('s3cret!'), true);
	assert.equal(await lock.isOpen(), true);
	session.set('cc_unlocked_until', String(Date.now() - 1));
	assert.equal(await lock.isOpen(), false, 'auto-lock after the timeout');
});

test('lock: same passcode gets a different salt each time; short passcodes are refused', async () => {
	const a = load(), b = load();
	await a.lock.enable('same-pass'); await b.lock.enable('same-pass');
	assert.notEqual(a.mem[a.lock.KEY].salt, b.mem[b.lock.KEY].salt);
	assert.notEqual(a.mem[a.lock.KEY].hash, b.mem[b.lock.KEY].hash);
	await assert.rejects(() => load().lock.enable('abc'));
});

test('lock: disabling needs the current passcode', async () => {
	const { lock } = load();
	await lock.enable('open-sesame');
	assert.equal(await lock.disable('nope'), false);
	assert.equal(await lock.isEnabled(), true);
	assert.equal(await lock.disable('open-sesame'), true);
	assert.equal(await lock.isEnabled(), false);
});
