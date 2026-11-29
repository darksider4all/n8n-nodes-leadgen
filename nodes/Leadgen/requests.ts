/**
 * Request builders for the Leadgen REST API. Pure functions, no n8n runtime calls, so they can be
 * tested on their own (see test/requests.test.js). Every request carries `src=n8n`, the
 * attribution label Leadgen uses to count calls that came through this node.
 */

export const BASE_URL = 'https://leadgen-api.adrianhomelab.com';
export const SRC = 'n8n';
export const FREE_KEY_URL = 'https://leadgen.adrianhomelab.com/start?src=n8n';
/** The API answers at most 100 rows per list call and has no offset or cursor. */
export const MAX_ROWS = 100;
/** POST /match_companies takes at most 500 rows per call. */
export const MATCH_BATCH = 500;

export type QueryValue = string | number | boolean;

export interface LeadgenRequest {
	method: 'GET' | 'POST' | 'DELETE';
	url: string;
	qs: Record<string, QueryValue>;
	headers: Record<string, string>;
	body?: Record<string, unknown>;
}

export interface MatchRow {
	name?: string;
	cui?: string;
	domain?: string;
	county?: string;
	ref?: string;
}

export interface CategoryFilters {
	legalForm?: string;
	activeOnly?: boolean;
	hasWebsite?: boolean;
	mainActivityOnly?: boolean;
	minRevenue?: number;
	maxRevenue?: number;
	minEmployees?: number;
	maxEmployees?: number;
	vatPayer?: 'any' | 'yes' | 'no';
	sort?: 'newest' | 'revenue' | 'employees';
	registeredSince?: string;
	registeredUntil?: string;
}

function isSet(value: unknown): value is QueryValue {
	if (value === undefined || value === null) return false;
	if (typeof value === 'string') return value.trim() !== '';
	if (typeof value === 'number') return Number.isFinite(value);
	return typeof value === 'boolean';
}

/** Drops empty values, trims strings and always adds src=n8n. */
export function query(params: Record<string, unknown>): Record<string, QueryValue> {
	const qs: Record<string, QueryValue> = {};
	for (const [key, value] of Object.entries(params)) {
		if (isSet(value)) qs[key] = typeof value === 'string' ? value.trim() : value;
	}
	qs.src = SRC;
	return qs;
}

/** Clamps a row count to what the API answers (1-100). */
export function clampLimit(limit: unknown, fallback = 10): number {
	const n = Math.floor(Number(limit));
	if (!Number.isFinite(n) || n < 1) return fallback;
	return Math.min(n, MAX_ROWS);
}

/** A date parameter from n8n (an ISO date-time) as the API wants it: YYYY-MM-DD. */
export function isoDay(value: unknown): string | undefined {
	if (typeof value !== 'string' || value.trim() === '') return undefined;
	const m = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
	return m ? m[1] : undefined;
}

/** Splits a comma, semicolon or newline separated list, dropping blanks. */
export function splitList(value: unknown): string[] {
	if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter((v) => v !== '');
	if (typeof value !== 'string') return [];
	return value
		.split(/[,;\n]/)
		.map((v) => v.trim())
		.filter((v) => v !== '');
}

function request(
	method: LeadgenRequest['method'],
	path: string,
	params: Record<string, unknown> = {},
	body?: Record<string, unknown>,
): LeadgenRequest {
	const out: LeadgenRequest = {
		method,
		url: `${BASE_URL}${path}`,
		qs: query(params),
		headers: { Accept: 'application/json' },
	};
	if (body !== undefined) out.body = body;
	return out;
}

function pathCui(cui: string): string {
	return encodeURIComponent(String(cui).trim());
}

export function searchCompanies(p: {
	query: string;
	limit?: number;
	county?: string;
	simplify?: boolean;
}): LeadgenRequest {
	return request('GET', '/lookup_business', {
		query: p.query,
		max_results: clampLimit(p.limit),
		county: p.county,
		compact: p.simplify ? true : undefined,
	});
}

export function companyProfile(p: {
	cui: string;
	website?: string;
	maxPages?: number;
	refresh?: boolean;
}): LeadgenRequest {
	return request('GET', '/enrich_company', {
		cui: p.cui,
		website: p.website,
		max_pages: p.maxPages,
		refresh: p.refresh ? true : undefined,
	});
}

export function companyByDomain(p: { domain: string; simplify?: boolean }): LeadgenRequest {
	return request('GET', '/find_company_by_domain', {
		domain: p.domain,
		compact: p.simplify ? true : undefined,
	});
}

/** Keeps only the filled fields of each row; an empty row stays `{}` so answers keep input order. */
export function cleanMatchRow(row: MatchRow): MatchRow {
	const out: MatchRow = {};
	for (const key of ['name', 'cui', 'domain', 'county', 'ref'] as const) {
		const value = row[key];
		if (isSet(value)) out[key] = String(value).trim();
	}
	return out;
}

export function matchCompanies(rows: MatchRow[], simplify?: boolean): LeadgenRequest {
	if (rows.length > MATCH_BATCH) {
		throw new RangeError(`At most ${MATCH_BATCH} rows per call, got ${rows.length}`);
	}
	return request(
		'POST',
		'/match_companies',
		{},
		{
			rows: rows.map(cleanMatchRow),
			compact: simplify === true,
		},
	);
}

/** Splits rows into batches the API accepts. */
export function batches<T>(rows: T[], size = MATCH_BATCH): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
	return out;
}

export function searchByCategory(p: {
	category: string;
	county?: string;
	limit?: number;
	simplify?: boolean;
	filters?: CategoryFilters;
}): LeadgenRequest {
	const f = p.filters ?? {};
	return request('GET', '/lookup_by_category', {
		category: p.category,
		county: p.county,
		max_results: clampLimit(p.limit),
		compact: p.simplify ? true : undefined,
		legal_form: f.legalForm,
		active_only: f.activeOnly,
		has_website: f.hasWebsite ? true : undefined,
		main_activity_only: f.mainActivityOnly ? true : undefined,
		min_revenue: f.minRevenue,
		max_revenue: f.maxRevenue,
		min_employees: f.minEmployees,
		max_employees: f.maxEmployees,
		vat_payer: f.vatPayer === 'yes' ? true : f.vatPayer === 'no' ? false : undefined,
		sort: f.sort,
		registered_since: isoDay(f.registeredSince),
		registered_until: isoDay(f.registeredUntil),
	});
}

export function searchByDirector(p: {
	name: string;
	limit?: number;
	prefix?: boolean;
	simplify?: boolean;
}): LeadgenRequest {
	return request('GET', '/lookup_director', {
		name: p.name,
		max_results: clampLimit(p.limit),
		prefix: p.prefix ? true : undefined,
		compact: p.simplify ? true : undefined,
	});
}

export function financialStatements(cui: string): LeadgenRequest {
	return request('GET', `/financials/${pathCui(cui)}`);
}

export function financialRatios(cui: string): LeadgenRequest {
	return request('GET', `/financials/${pathCui(cui)}/ratios`);
}

export function watchCompanies(cuis: string[]): LeadgenRequest {
	return request('POST', '/watches', {}, { companies: cuis });
}

export function watchCaen(code: string, county?: string): LeadgenRequest {
	const item: Record<string, string> = { code: code.trim() };
	if (isSet(county)) item.county = String(county).trim();
	return request('POST', '/watches', {}, { caen: [item] });
}

export function unwatch(p: {
	kind: 'company' | 'caen';
	target: string;
	county?: string;
}): LeadgenRequest {
	return request('DELETE', '/watches', {
		kind: p.kind,
		target: p.target,
		county: p.kind === 'caen' ? p.county : undefined,
	});
}

export function listWatches(): LeadgenRequest {
	return request('GET', '/watches');
}
