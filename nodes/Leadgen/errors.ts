/**
 * Turns a Leadgen refusal (HTTP status + JSON body) into a plain-words message for the n8n UI.
 * Pure, so it is tested on its own (see test/requests.test.js).
 *
 * Leadgen answers refusals as `{error, message, ...}`, often repeated under `detail` (FastAPI);
 * parameter checks answer 422 with `detail` as a list.
 */
import { FREE_KEY_URL } from './requests';

export interface RefusalText {
	message: string;
	description: string;
}

interface RefusalBody {
	error?: string;
	message?: string;
	limit?: number;
}

function asObject(value: unknown): Record<string, unknown> | undefined {
	return value !== null && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

function str(value: unknown): string | undefined {
	return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

/** The refusal fields, wherever the server put them. */
export function refusalBody(body: unknown): RefusalBody {
	let parsed = body;
	if (typeof parsed === 'string') {
		try {
			parsed = JSON.parse(parsed);
		} catch {
			return { message: str(parsed) };
		}
	}
	const top = asObject(parsed) ?? {};
	const detail = asObject(top.detail) ?? {};
	const limit = typeof top.limit === 'number' ? top.limit : detail.limit;
	return {
		error: str(top.error) ?? str(detail.error),
		message: str(top.message) ?? str(detail.message) ?? str(top.detail),
		limit: typeof limit === 'number' ? limit : undefined,
	};
}

function validationText(body: unknown): string | undefined {
	const top = asObject(body);
	if (!top || !Array.isArray(top.detail)) return undefined;
	const parts = top.detail
		.map((d) => {
			const o = asObject(d);
			if (!o) return undefined;
			const loc = Array.isArray(o.loc) ? o.loc.filter((l) => l !== 'query' && l !== 'body') : [];
			const msg = str(o.msg);
			return msg ? (loc.length ? `${loc.join('.')}: ${msg}` : msg) : undefined;
		})
		.filter((p): p is string => p !== undefined);
	return parts.length ? parts.join('; ') : undefined;
}

export function describeRefusal(statusCode: number, body: unknown): RefusalText {
	const b = refusalBody(body);
	const said = b.message ? `${b.message} ` : '';

	if (statusCode === 429) {
		if (b.error === 'rate_limited') {
			return {
				message: 'Too many requests in a short time',
				description: `${said}Wait a minute, then run the workflow again. This is the per-minute guard, not the daily limit.`,
			};
		}
		return {
			message: 'Daily lookup limit reached',
			description:
				`${said}Leadgen allows 5 lookups a day without a key and 50 a day with a free key ` +
				`(an email address, no payment): ${FREE_KEY_URL} . The count resets at midnight, Romania time.`,
		};
	}
	if (statusCode === 401) {
		return {
			message: 'The API key is not recognised',
			description: `Check the key in the Leadgen API credentials, or get a free key at ${FREE_KEY_URL}`,
		};
	}
	if (statusCode === 403 && b.error === 'cross_origin_requires_key') {
		return {
			message: 'Leadgen needs an API key for this call',
			description: `Calls sent from a browser page need a key. Add a free key in the Leadgen API credentials: ${FREE_KEY_URL}`,
		};
	}
	if (statusCode === 402) {
		// A full watchlist answers 402 with the watch results and `limits`; other 402s are plan or
		// credit refusals (plan_required, paid_tool, insufficient_credits) with their own message.
		const top = asObject(typeof body === 'string' ? undefined : body);
		if (top && asObject(top.limits)) {
			return {
				message: 'The watchlist is full',
				description: `${said}Stop watching something first (Watchlist > Remove), or see the plans at https://leadgen-checkout.adrianhomelab.com/?src=n8n`,
			};
		}
		return {
			message: b.message ?? 'This needs a paid plan',
			description: `${b.error ? `Code: ${b.error}. ` : ''}Plans: https://leadgen-checkout.adrianhomelab.com/?src=n8n`,
		};
	}
	if (statusCode === 422) {
		return {
			message: 'Leadgen did not accept the parameters',
			description: validationText(body) ?? b.message ?? 'Check the values given to the node.',
		};
	}
	if (statusCode === 400 && b.error === 'invalid_cui') {
		return {
			message: 'That CUI is not valid',
			description: said.trim() || 'Check the tax code (CUI).',
		};
	}
	if (statusCode === 400 && b.error === 'invalid_domain') {
		return {
			message: 'That is not a public website domain',
			description: said.trim() || 'Give a domain such as example.ro or a full URL.',
		};
	}
	if (statusCode === 404) {
		return {
			message: b.error === 'unknown_cui' ? 'No company with that CUI in the registry' : 'Not found',
			description: said.trim() || 'Leadgen holds nothing for that value.',
		};
	}
	if (statusCode >= 500) {
		return {
			message: 'Leadgen is not answering right now',
			description: `${said}Try again in a few minutes.`,
		};
	}
	return {
		message: b.message ?? `Leadgen refused the request (HTTP ${statusCode})`,
		description: b.error ? `Code: ${b.error}` : `HTTP ${statusCode}`,
	};
}
