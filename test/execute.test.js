// Runs the node's execute() against a stubbed n8n context: output items, pairing, refusals.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { Leadgen } = require('../dist/nodes/Leadgen/Leadgen.node.js');

/** A minimal IExecuteFunctions: parameters per item, canned responses, recorded requests. */
function context({ items, params, responses, continueOnFail = false }) {
	const sent = [];
	const ctx = {
		getInputData: () => items.map((json) => ({ json })),
		getNodeParameter: (name, i, fallback) => {
			const p = typeof params === 'function' ? params(i) : params;
			return name in p ? p[name] : fallback;
		},
		getNode: () => ({ name: 'Leadgen', type: 'n8n-nodes-leadgen.leadgen', typeVersion: 1 }),
		continueOnFail: () => continueOnFail,
		helpers: {
			httpRequestWithAuthentication: async (credential, options) => {
				sent.push({ credential, options });
				const next = responses.shift();
				if (!next) throw new Error('no canned response left');
				return next;
			},
		},
	};
	return { ctx, sent };
}

const run = (ctx) => new Leadgen().execute.call(ctx);

test('a list operation outputs one item per row, paired with its input item', async () => {
	const { ctx, sent } = context({
		items: [{}],
		params: {
			resource: 'search',
			operation: 'byCategory',
			category: '4321',
			county: 'Cluj',
			limit: 2,
		},
		responses: [
			{ statusCode: 200, body: { results: [{ cui: '1' }, { cui: '2' }], matchTotal: 9 } },
		],
	});
	const [out] = await run(ctx);
	assert.deepEqual(out, [
		{ json: { cui: '1' }, pairedItem: { item: 0 } },
		{ json: { cui: '2' }, pairedItem: { item: 0 } },
	]);
	assert.equal(sent[0].credential, 'leadgenApi');
	assert.equal(sent[0].options.url, 'https://leadgen-api.adrianhomelab.com/lookup_by_category');
	assert.equal(sent[0].options.qs.src, 'n8n');
	assert.equal(sent[0].options.ignoreHttpStatusErrors, true);
	assert.equal(sent[0].options.returnFullResponse, true);
});

test('Split Into Items off returns the whole answer', async () => {
	const body = { results: [{ cui: '1' }], matchTotal: 9, truncated: true };
	const { ctx } = context({
		items: [{}],
		params: {
			resource: 'search',
			operation: 'byCategory',
			category: '4321',
			splitIntoItems: false,
		},
		responses: [{ statusCode: 200, body }],
	});
	const [out] = await run(ctx);
	assert.deepEqual(out, [{ json: body, pairedItem: { item: 0 } }]);
});

test('Match a List sends every input item in one call and pairs the answers back', async () => {
	const rows = [{ company: 'Dedeman' }, { company: '' }, { company: 'Kaufland' }];
	const { ctx, sent } = context({
		items: rows,
		params: (i) => ({
			resource: 'company',
			operation: 'match',
			matchName: rows[i].company,
			simplify: true,
		}),
		responses: [
			{
				statusCode: 200,
				body: { results: [{ status: 'matched' }, { status: 'error' }, { status: 'no_match' }] },
			},
		],
	});
	const [out] = await run(ctx);
	assert.equal(sent.length, 1);
	assert.deepEqual(sent[0].options.body, {
		rows: [{ name: 'Dedeman' }, {}, { name: 'Kaufland' }],
		compact: true,
	});
	assert.deepEqual(
		out.map((o) => [o.json.status, o.pairedItem.item]),
		[
			['matched', 0],
			['error', 1],
			['no_match', 2],
		],
	);
});

test('Match a List refuses an answer that does not line up with the rows sent', async () => {
	const { ctx } = context({
		items: [{}, {}],
		params: { resource: 'company', operation: 'match', matchName: 'x' },
		responses: [{ statusCode: 200, body: { rows: [] } }],
	});
	await assert.rejects(run(ctx), /answered no rows for 2 sent/);
});

test('a 429 becomes the plain-words limit message with the free-key link', async () => {
	const { ctx } = context({
		items: [{}],
		params: { resource: 'financial', operation: 'getStatements', cui: '2816464' },
		responses: [
			{ statusCode: 429, body: { error: 'daily_limit_reached', message: 'All 50 used today.' } },
		],
	});
	await assert.rejects(run(ctx), (err) => {
		assert.equal(err.message, 'Daily lookup limit reached');
		assert.match(err.description, /start\?src=n8n/);
		assert.equal(err.httpCode, '429');
		return true;
	});
});

test('with Continue On Fail the refusal goes into the item', async () => {
	const { ctx } = context({
		items: [{}, {}],
		params: { resource: 'financial', operation: 'getRatios', cui: '2816464' },
		responses: [
			{ statusCode: 404, body: { detail: { error: 'unknown_cui' } } },
			{ statusCode: 200, body: { found: true } },
		],
		continueOnFail: true,
	});
	const [out] = await run(ctx);
	assert.deepEqual(out, [
		{ json: { error: 'No company with that CUI in the registry' }, pairedItem: { item: 0 } },
		{ json: { found: true }, pairedItem: { item: 1 } },
	]);
});

test('Remove answers { deleted: true }; Add with no CUI is refused before any call', async () => {
	const del = context({
		items: [{}],
		params: { resource: 'watch', operation: 'remove', kind: 'company', target: '14399840' },
		responses: [{ statusCode: 200, body: { ok: true, removed: 1 } }],
	});
	assert.deepEqual((await run(del.ctx))[0], [{ json: { deleted: true }, pairedItem: { item: 0 } }]);
	assert.equal(del.sent[0].options.method, 'DELETE');

	const add = context({
		items: [{}],
		params: { resource: 'watch', operation: 'add', kind: 'company', cuis: ' , ' },
		responses: [],
	});
	await assert.rejects(run(add.ctx), /Give at least one CUI to watch/);
	assert.equal(add.sent.length, 0);
});
