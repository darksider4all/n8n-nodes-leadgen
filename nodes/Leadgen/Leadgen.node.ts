import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	companyProperties,
	financialProperties,
	resourceProperty,
	searchProperties,
	watchProperties,
} from './descriptions';
import { describeRefusal } from './errors';
import type { CategoryFilters, LeadgenRequest, MatchRow } from './requests';
import {
	batches,
	companyByDomain,
	companyProfile,
	financialRatios,
	financialStatements,
	listWatches,
	matchCompanies,
	searchByCategory,
	searchByDirector,
	searchCompanies,
	splitList,
	unwatch,
	watchCaen,
	watchCompanies,
} from './requests';

interface FullResponse {
	statusCode: number;
	body: unknown;
}

/** Sends one request with the Leadgen API credentials; a refusal becomes a plain-words NodeApiError. */
async function send(
	ctx: IExecuteFunctions,
	req: LeadgenRequest,
	itemIndex: number,
): Promise<IDataObject> {
	const options: IHttpRequestOptions = {
		method: req.method,
		url: req.url,
		qs: req.qs,
		headers: req.headers,
		json: true,
		ignoreHttpStatusErrors: true,
		returnFullResponse: true,
	};
	if (req.body !== undefined) options.body = req.body;

	const response = (await ctx.helpers.httpRequestWithAuthentication.call(
		ctx,
		'leadgenApi',
		options,
	)) as FullResponse;

	if (response.statusCode >= 400) {
		const { message, description } = describeRefusal(response.statusCode, response.body);
		const body =
			response.body !== null && typeof response.body === 'object'
				? (response.body as JsonObject)
				: ({ body: String(response.body ?? '') } as JsonObject);
		throw new NodeApiError(ctx.getNode(), body, {
			message,
			description,
			httpCode: String(response.statusCode),
			itemIndex,
		});
	}
	return (response.body ?? {}) as IDataObject;
}

function rowsOf(answer: IDataObject, key: string): IDataObject[] {
	const rows = answer[key];
	return Array.isArray(rows) ? (rows as IDataObject[]) : [];
}

function str(ctx: IExecuteFunctions, name: string, i: number, fallback = ''): string {
	return String(ctx.getNodeParameter(name, i, fallback) ?? '').trim();
}

export class Leadgen implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Leadgen',
		name: 'leadgen',
		icon: { light: 'file:leadgen.svg', dark: 'file:leadgen.dark.svg' },
		group: ['transform'],
		version: [1],
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Romanian companies by name, CAEN code, director or website, with financial statements (ONRC and Ministry of Finance open data)',
		defaults: {
			name: 'Leadgen',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'leadgenApi',
				required: true,
			},
		],
		properties: [
			resourceProperty,
			...companyProperties,
			...searchProperties,
			...financialProperties,
			...watchProperties,
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;

		// Match a list: every input item is one row, sent in batches of up to 500.
		if (resource === 'company' && operation === 'match') {
			const rows: MatchRow[] = items.map((_, i) => {
				const options = this.getNodeParameter('options', i, {}) as IDataObject;
				return {
					name: str(this, 'matchName', i),
					cui: str(this, 'matchCui', i),
					domain: str(this, 'matchDomain', i),
					county: String(options.county ?? ''),
					ref: String(options.ref ?? ''),
				};
			});
			const simplify = this.getNodeParameter('simplify', 0, true) as boolean;
			let offset = 0;
			for (const batch of batches(rows)) {
				const first = offset;
				offset += batch.length;
				try {
					const answer = await send(this, matchCompanies(batch, simplify), first);
					const results = answer.results;
					if (!Array.isArray(results) || results.length !== batch.length) {
						throw new NodeOperationError(
							this.getNode(),
							`Leadgen answered ${Array.isArray(results) ? results.length : 'no'} rows for ${batch.length} sent`,
							{ itemIndex: first },
						);
					}
					batch.forEach((_, j) => {
						returnData.push({
							json: results[j] as IDataObject,
							pairedItem: { item: first + j },
						});
					});
				} catch (error) {
					if (!this.continueOnFail()) {
						if (error instanceof NodeApiError) {
							throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
						}
						throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: first });
					}
					batch.forEach((_, j) => {
						returnData.push({
							json: { error: (error as Error).message },
							pairedItem: { item: first + j },
						});
					});
				}
			}
			return [returnData];
		}

		for (let i = 0; i < items.length; i++) {
			try {
				let req: LeadgenRequest;
				let listKey: string | undefined;
				let split = false;

				if (resource === 'company' && operation === 'search') {
					const options = this.getNodeParameter('options', i, {}) as IDataObject;
					req = searchCompanies({
						query: str(this, 'query', i),
						limit: this.getNodeParameter('limit', i, 50) as number,
						county: options.county as string | undefined,
						simplify: this.getNodeParameter('simplify', i, true) as boolean,
					});
					listKey = 'results';
					split = this.getNodeParameter('splitIntoItems', i, true) as boolean;
				} else if (resource === 'company' && operation === 'getProfile') {
					const options = this.getNodeParameter('options', i, {}) as IDataObject;
					req = companyProfile({
						cui: str(this, 'cui', i),
						website: options.website as string | undefined,
						maxPages: options.maxPages as number | undefined,
						refresh: options.refresh as boolean | undefined,
					});
				} else if (resource === 'company' && operation === 'findByDomain') {
					req = companyByDomain({
						domain: str(this, 'domain', i),
						simplify: this.getNodeParameter('simplify', i, true) as boolean,
					});
				} else if (resource === 'search' && operation === 'byCategory') {
					req = searchByCategory({
						category: str(this, 'category', i),
						county: str(this, 'county', i),
						limit: this.getNodeParameter('limit', i, 50) as number,
						simplify: this.getNodeParameter('simplify', i, true) as boolean,
						filters: this.getNodeParameter('filters', i, {}) as CategoryFilters,
					});
					listKey = 'results';
					split = this.getNodeParameter('splitIntoItems', i, true) as boolean;
				} else if (resource === 'search' && operation === 'byDirector') {
					const options = this.getNodeParameter('options', i, {}) as IDataObject;
					req = searchByDirector({
						name: str(this, 'name', i),
						limit: this.getNodeParameter('limit', i, 50) as number,
						prefix: options.prefix as boolean | undefined,
						simplify: this.getNodeParameter('simplify', i, true) as boolean,
					});
					listKey = 'results';
					split = this.getNodeParameter('splitIntoItems', i, true) as boolean;
				} else if (resource === 'financial' && operation === 'getStatements') {
					req = financialStatements(str(this, 'cui', i));
				} else if (resource === 'financial' && operation === 'getRatios') {
					req = financialRatios(str(this, 'cui', i));
				} else if (resource === 'watch' && operation === 'list') {
					req = listWatches();
					listKey = 'watches';
					split = this.getNodeParameter('splitIntoItems', i, true) as boolean;
				} else if (resource === 'watch' && operation === 'add') {
					const kind = this.getNodeParameter('kind', i) as string;
					if (kind === 'company') {
						const cuis = splitList(this.getNodeParameter('cuis', i, ''));
						if (cuis.length === 0) {
							throw new NodeOperationError(this.getNode(), 'Give at least one CUI to watch', {
								itemIndex: i,
							});
						}
						req = watchCompanies(cuis);
					} else {
						req = watchCaen(str(this, 'code', i), str(this, 'county', i));
					}
				} else if (resource === 'watch' && operation === 'remove') {
					const kind = this.getNodeParameter('kind', i) as 'company' | 'caen';
					req = unwatch({
						kind,
						target: kind === 'company' ? str(this, 'target', i) : str(this, 'code', i),
						county: kind === 'caen' ? str(this, 'county', i) : undefined,
					});
					await send(this, req, i);
					returnData.push({ json: { deleted: true }, pairedItem: { item: i } });
					continue;
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`The operation "${operation}" is not known for "${resource}"`,
						{ itemIndex: i },
					);
				}

				const answer = await send(this, req, i);
				if (listKey && split) {
					for (const row of rowsOf(answer, listKey)) {
						returnData.push({ json: row, pairedItem: { item: i } });
					}
				} else {
					returnData.push({ json: answer, pairedItem: { item: i } });
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: i },
					});
					continue;
				}
				if (error instanceof NodeApiError) {
					// Re-wrapping a NodeApiError hands back the original, with its plain-words message.
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
