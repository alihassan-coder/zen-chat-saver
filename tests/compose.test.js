const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
function load(...files) {
	const ctx = { console };
	ctx.globalThis = ctx;
	vm.createContext(ctx);
	for (const f of files) vm.runInContext(read(f), ctx);
	return ctx.Zen;
}
const chat = { title: 'Trip "plan"', messages: [
	{ role: 'user', text: 'Plan a trip' },
	{ role: 'assistant', text: 'Day 1:\n```js\nconsole.log(1)\n```\nthen\n```\nsecond\n```' },
	{ role: 'user', text: 'Shorter please' },
	{ role: 'assistant', text: 'Lisbon, 2 days.' }
] };

test('compose: quote prefixes every line and ignores empty selections', () => {
	const { compose } = load('src/core/compose.js');
	assert.equal(compose.quote('one\ntwo'), '> one\n> two\n\n');
	assert.equal(compose.quote('a\n\nb'), '> a\n>\n> b\n\n', 'blank lines stay quoted without trailing spaces');
	assert.equal(compose.quote('   '), '');
	assert.equal(compose.quote(null), '');
});

test('compose: last message by role, code blocks, last N', () => {
	const { compose } = load('src/core/compose.js');
	assert.equal(compose.lastMessage(chat, 'assistant').text, 'Lisbon, 2 days.');
	assert.equal(compose.lastMessage(chat, 'user').text, 'Shorter please');
	assert.equal(compose.lastMessage({ messages: [] }, 'user'), null);
	assert.equal(compose.lastMessage(null, 'user'), null);
	assert.deepEqual(Array.from(compose.codeBlocks(chat.messages[1].text)), ['console.log(1)', 'second']);
	assert.equal(compose.lastN(chat, 2, 'Claude'), 'You: Shorter please\n\nClaude: Lisbon, 2 days.');
	assert.equal(compose.lastN(chat, 0, 'Claude').split('\n\nYou: ').length, 2, 'n=0 means everything');
});

test('compose: continue prompt wraps a transcript, escapes the title and can stop part-way', () => {
	const { compose } = load('src/core/compose.js');
	const p = compose.continuePrompt(chat, 2, 'ChatGPT');
	assert.match(p, /<transcript title="Trip 'plan'">/);
	assert.match(p, /reply only with "Ready\."/);
	assert.match(p, /You: Plan a trip/);
	assert.match(p, /ChatGPT: Day 1:/);
	assert.ok(!p.includes('Shorter please'), 'messages after the fork point are left out');
});

test('compose: very long chats keep the newest messages and say so', () => {
	const { compose } = load('src/core/compose.js');
	const big = { messages: Array.from({ length: 50 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `message ${i} ` + 'x'.repeat(2000) })) };
	const t = compose.transcript(big.messages, 'AI', 10000);
	assert.ok(t.length < 12000);
	assert.ok(t.startsWith('[earlier messages trimmed]'));
	assert.ok(t.includes('message 49'), 'newest kept');
	assert.ok(!t.includes('message 0 '), 'oldest dropped');
	const one = compose.transcript([{ role: 'user', text: 'y'.repeat(5000) }], 'AI', 100);
	assert.ok(one.includes('[trimmed]') && one.length < 200, 'a single huge message is cut, not dropped');
});

test('features: every entry says where to find it; site filtering works', () => {
	const { features } = load('src/core/features.js');
	assert.ok(features.FEATURES.length >= 15);
	for (const f of features.FEATURES) {
		assert.ok(f.title && f.where && f.text && f.group, `incomplete entry: ${JSON.stringify(f)}`);
		assert.ok(['both', 'claude', 'chatgpt'].includes(f.site));
	}
	const titles = (site) => features.forSite(site).flatMap((g) => g.items.map((i) => i.title));
	assert.ok(titles('claude').some((t) => /Usage bars/.test(t)) && !titles('chatgpt').some((t) => /Usage bars/.test(t)));
	assert.ok(titles('chatgpt').some((t) => /Which model/.test(t)) && !titles('claude').some((t) => /Which model/.test(t)));
	for (const t of ['Quote selected text', 'Panic hide', 'Passcode lock']) assert.ok(titles('claude').includes(t) && titles('chatgpt').includes(t), `${t} is on both sites`);
});
