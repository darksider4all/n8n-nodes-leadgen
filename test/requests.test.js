// Local checks of the request builders, the refusal wording and the credential.
// Runs against the compiled package: `npm test` (builds first). Node's own test runner, no dependencies.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const r = require('../dist/nodes/Leadgen/requests.js');
const { describeRefusal } = require('../dist/nodes/Leadgen/errors.js');
const { LeadgenApi } = require('../dist/credentials/LeadgenApi.credentials.js');
const { Leadgen } = require('../dist/nodes/Leadgen/Leadgen.node.js');

const BASE = 'https://leadgen-api.adrianhomelab.com';

test('every request goes to the API host, asks for JSON and carries src=n8n', () => {
	const all = [
		r.searchCompanies({ query: 'dedeman' }),
		r.companyProfile({ cui: '2816464' }),
		r.companyByDomain({ domain: 'dedeman.ro' }),
		r.matchCompanies([{ name: 'Dedeman' }]),
		r.searchByCategory({ category: '4321' }),
		r.searchByDirector({ name: 'pop maria' }),
		r.financialStatements('2816464'),
		r.financialRatios('2816464'),
		r.watchCompanies(['14399840']),
		r.watchCaen('4321'),
		r.unwatch({ kind: 'company', target: '14399840' }),
		r.listWatches(),
	];
	for (const req of all) {
		assert.ok(req.url.startsWith(`${BASE}/`), req.url);
		assert.equal(req.qs.src, 'n8n', req.url);
		assert.deepEqual(req.headers, { Accept: 'application/json' });
	}
});

test('search by name or CUI', () => {
	const req = r.searchCompanies({
		query: '  dedeman ',
		limit: 500,
		county: 'Bacau',
		simplify: true,
	});
	assert.equal(req.method, 'GET');
	assert.equal(req.url, `${BASE}/lookup_business`);
	assert.deepEqual(req.qs, {
		query: 'dedeman',
		max_results: 100,
		county: 'Bacau',
		compact: true,
		src: 'n8n',
	});
	const plain = r.searchCompanies({ query: 'RO14399840', simplify: false });
	assert.deepEqual(plain.qs, { query: 'RO14399840', max_results: 10, src: 'n8n' });
});

test('full profile and domain', () => {
	const p = r.companyProfile({ cui: 'RO2816464', website: '', maxPages: 3, refresh: true });
	assert.equal(p.url, `${BASE}/enrich_company`);
	assert.deepEqual(p.qs, { cui: 'RO2816464', max_pages: 3, refresh: true, src: 'n8n' });
	const d = r.companyByDomain({ domain: 'https://www.emag.ro/', simplify: true });
	assert.equal(d.url, `${BASE}/find_company_by_domain`);
	assert.deepEqual(d.qs, { domain: 'https://www.emag.ro/', compact: true, src: 'n8n' });
});

test('match a list: POST body keeps input order, drops blank fields, batches of 500', () => {
	const req = r.matchCompanies(
		[{ name: 'Dedeman', county: 'Bacau', cui: '', ref: 'crm-1' }, { cui: 'RO14399840' }, {}],
		true,
	);
	assert.equal(req.method, 'POST');
	assert.equal(req.url, `${BASE}/match_companies`);
	assert.deepEqual(req.qs, { src: 'n8n' });
	assert.deepEqual(req.body, {
		rows: [{ name: 'Dedeman', county: 'Bacau', ref: 'crm-1' }, { cui: 'RO14399840' }, {}],
		compact: true,
	});
	assert.throws(() => r.matchCompanies(new Array(501).fill({ name: 'x' })), RangeError);
	assert.deepEqual(
		r.batches(new Array(1201).fill(0)).map((b) => b.length),
		[500, 500, 201],
	);
});

test('search by CAEN code or topic maps every filter', () => {
	const req = r.searchByCategory({
		category: '4321,4322',
		county: 'Cluj,Iasi',
		limit: 25,
		simplify: true,
		filters: {
			legalForm: 'SRL,SA',
			activeOnly: false,
			hasWebsite: true,
			mainActivityOnly: true,
			minRevenue: 100000,
			maxEmployees: 50,
			vatPayer: 'no',
			sort: 'revenue',
			registeredSince: '2025-01-01T00:00:00.000+02:00',
			registeredUntil: '',
		},
	});
	assert.equal(req.url, `${BASE}/lookup_by_category`);
	assert.deepEqual(req.qs, {
		category: '4321,4322',
		county: 'Cluj,Iasi',
		max_results: 25,
		compact: true,
		legal_form: 'SRL,SA',
		active_only: false,
		has_website: true,
		main_activity_only: true,
		min_revenue: 100000,
		max_employees: 50,
		vat_payer: false,
		sort: 'revenue',
		registered_since: '2025-01-01',
		src: 'n8n',
	});
	const any = r.searchByCategory({ category: 'software', filters: { vatPayer: 'any' } });
	assert.equal('vat_payer' in any.qs, false);
});

test('search by director', () => {
	const req = r.searchByDirector({ name: 'pop maria', limit: 0, prefix: true, simplify: false });
	assert.equal(req.url, `${BASE}/lookup_director`);
	assert.deepEqual(req.qs, { name: 'pop maria', max_results: 10, prefix: true, src: 'n8n' });
});

test('financials use the CUI in the path, encoded', () => {
	assert.equal(r.financialStatements(' RO2816464 ').url, `${BASE}/financials/RO2816464`);
	assert.equal(r.financialRatios('2816464').url, `${BASE}/financials/2816464/ratios`);
	assert.equal(r.financialStatements('1/2').url, `${BASE}/financials/1%2F2`);
});

test('watchlist: add, remove, list', () => {
	const add = r.watchCompanies(r.splitList('14399840, RO2816464;\n 123 ,'));
	assert.equal(add.method, 'POST');
	assert.equal(add.url, `${BASE}/watches`);
	assert.deepEqual(add.body, { companies: ['14399840', 'RO2816464', '123'] });
	assert.deepEqual(r.watchCaen(' 4321 ', 'Cluj').body, {
		caen: [{ code: '4321', county: 'Cluj' }],
	});
	assert.deepEqual(r.watchCaen('4321', '').body, { caen: [{ code: '4321' }] });
	const del = r.unwatch({ kind: 'caen', target: '4321', county: 'Cluj' });
	assert.equal(del.method, 'DELETE');
	assert.deepEqual(del.qs, { kind: 'caen', target: '4321', county: 'Cluj', src: 'n8n' });
	assert.deepEqual(r.unwatch({ kind: 'company', target: '14399840', county: 'Cluj' }).qs, {
		kind: 'company',
		target: '14399840',
		src: 'n8n',
	});
	assert.equal(r.listWatches().method, 'GET');
});

test('the credential sends the key as a Bearer header, src=n8n, and tests on GET /usage', () => {
	const cred = new LeadgenApi();
	assert.equal(cred.name, 'leadgenApi');
	assert.equal(cred.displayName, 'Leadgen API');
	assert.equal(cred.authenticate.type, 'generic');
	assert.equal(
		cred.authenticate.properties.headers.Authorization,
		'=Bearer {{$credentials.apiKey}}',
	);
	assert.deepEqual(cred.authenticate.properties.qs, { src: 'n8n' });
	assert.equal(cred.test.request.baseURL, BASE);
	assert.equal(cred.test.request.url, '/usage');
	assert.deepEqual(cred.test.request.qs, { src: 'n8n' });
	assert.equal(cred.properties[0].typeOptions.password, true);
});

test('the node uses the credential and offers the four resources', () => {
	const d = new Leadgen().description;
	assert.deepEqual(d.credentials, [{ name: 'leadgenApi', required: true }]);
	const resource = d.properties.find((p) => p.name === 'resource');
	assert.deepEqual(
		resource.options.map((o) => o.value),
		['company', 'financial', 'search', 'watch'],
	);
});

test('refusals in plain words', () => {
	const daily = describeRefusal(429, {
		error: 'daily_limit_reached',
		message: 'All 50 lookups used today.',
		detail: { error: 'daily_limit_reached' },
	});
	assert.equal(daily.message, 'Daily lookup limit reached');
	assert.match(daily.description, /All 50 lookups used today\./);
	assert.match(daily.description, /https:\/\/leadgen\.adrianhomelab\.com\/start\?src=n8n/);

	const burst = describeRefusal(429, {
		detail: { error: 'rate_limited', message: 'Too many requests.' },
	});
	assert.equal(burst.message, 'Too many requests in a short time');
	assert.doesNotMatch(burst.description, /start\?src=n8n/);

	const cors = describeRefusal(403, { error: 'cross_origin_requires_key' });
	assert.equal(cors.message, 'Leadgen needs an API key for this call');
	assert.match(cors.description, /start\?src=n8n/);

	assert.equal(
		describeRefusal(401, { error: 'invalid_api_key' }).message,
		'The API key is not recognised',
	);
	assert.equal(
		describeRefusal(400, { detail: { error: 'invalid_cui', message: 'Bad check digit.' } })
			.description,
		'Bad check digit.',
	);
	assert.equal(
		describeRefusal(404, { detail: { error: 'unknown_cui' } }).message,
		'No company with that CUI in the registry',
	);
	assert.equal(
		describeRefusal(422, {
			detail: [{ loc: ['query', 'max_results'], msg: 'Input should be less than or equal to 100' }],
		}).description,
		'max_results: Input should be less than or equal to 100',
	);
	assert.equal(
		describeRefusal(502, '<html>bad gateway</html>').message,
		'Leadgen is not answering right now',
	);

	// n8n's UX rules: no "error", "problem" or "failure" in what the user reads.
	for (const [code, body] of [
		[429, {}],
		[429, { error: 'rate_limited' }],
		[401, {}],
		[403, { error: 'cross_origin_requires_key' }],
		[402, {}],
		[422, {}],
		[404, {}],
		[500, {}],
		[418, {}],
	]) {
		const { message } = describeRefusal(code, body);
		assert.doesNotMatch(message, /error|problem|failure|mistake/i, `${code}: ${message}`);
	}
});

test('402: a full watchlist versus a paid-plan refusal', () => {
	const full = describeRefusal(402, {
		error: 'plan_required',
		message: 'Free holds 3.',
		limits: { max: 3 },
	});
	assert.equal(full.message, 'The watchlist is full');
	const paid = describeRefusal(402, { error: 'paid_tool', message: 'Ratios are on Pro.' });
	assert.equal(paid.message, 'Ratios are on Pro.');
	assert.match(paid.description, /paid_tool/);
});
