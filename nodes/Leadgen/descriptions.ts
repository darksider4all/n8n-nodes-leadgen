import type { INodeProperties } from 'n8n-workflow';

const simplify = (resource: string, operation: string[]): INodeProperties => ({
	displayName: 'Simplify',
	name: 'simplify',
	type: 'boolean',
	default: true,
	description:
		'Whether to return a short preset per company (name, CUI, county, city, legal form, risk level, phone, website, latest revenue and headcount, record URL) instead of the full record',
	displayOptions: { show: { resource: [resource], operation } },
});

const splitIntoItems = (resource: string, operation: string[]): INodeProperties => ({
	displayName: 'Split Into Items',
	name: 'splitIntoItems',
	type: 'boolean',
	default: true,
	description:
		'Whether to output one item per row. Turn off to get the whole answer as one item, with its totals, warnings and data dates (asOf).',
	displayOptions: { show: { resource: [resource], operation } },
});

const limit = (resource: string, operation: string[]): INodeProperties => ({
	displayName: 'Limit',
	name: 'limit',
	type: 'number',
	typeOptions: { minValue: 1, maxValue: 100 },
	default: 50,
	description: 'Max number of results to return',
	hint: 'The API answers at most 100 rows per call and has no further pages',
	displayOptions: { show: { resource: [resource], operation } },
});

const cui = (resource: string, operation: string[]): INodeProperties => ({
	displayName: 'CUI',
	name: 'cui',
	type: 'string',
	required: true,
	default: '',
	placeholder: 'e.g. RO14399840',
	description: 'The tax code (CUI), with or without the RO prefix',
	displayOptions: { show: { resource: [resource], operation } },
});

export const resourceProperty: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Company', value: 'company' },
		{ name: 'Financial', value: 'financial' },
		{ name: 'Search', value: 'search' },
		{ name: 'Watchlist', value: 'watch' },
	],
	default: 'company',
};

export const companyProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['company'] } },
		options: [
			{
				name: 'Find by Domain',
				value: 'findByDomain',
				description: 'Find the company behind a website domain',
				action: 'Find a company by website domain',
			},
			{
				name: 'Get Full Profile',
				value: 'getProfile',
				description: 'Get the registry record plus the contacts found on the company website',
				action: 'Get a company full profile',
			},
			{
				name: 'Match a List',
				value: 'match',
				description:
					'Match each input item (name, CUI or domain) to a company; up to 500 items per call',
				action: 'Match a list of records to companies',
			},
			{
				name: 'Search by Name or CUI',
				value: 'search',
				description: 'Find companies by name (ranked candidates) or by CUI (exact)',
				action: 'Search companies by name or CUI',
			},
		],
		default: 'search',
	},

	// Search by name or CUI
	{
		displayName: 'Name or CUI',
		name: 'query',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. dedeman',
		description:
			'A company name (diacritics optional) or a CUI. RO prefix, spaces, hyphens and leading zeros are accepted.',
		displayOptions: { show: { resource: ['company'], operation: ['search'] } },
	},
	limit('company', ['search']),
	simplify('company', ['search']),
	splitIntoItems('company', ['search']),
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: { show: { resource: ['company'], operation: ['search'] } },
		options: [
			{
				displayName: 'County',
				name: 'county',
				type: 'string',
				default: '',
				placeholder: 'e.g. Cluj',
				description: 'Companies registered in this county rank higher. A hint, not a filter.',
			},
		],
	},

	// Get full profile
	cui('company', ['getProfile']),
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: { show: { resource: ['company'], operation: ['getProfile'] } },
		options: [
			{
				displayName: 'Max Pages',
				name: 'maxPages',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 20 },
				default: 5,
				description: 'Pages of the website to read: the first page, then links on the same site',
			},
			{
				displayName: 'Read Again Now',
				name: 'refresh',
				type: 'boolean',
				default: false,
				description:
					'Whether to read the site now instead of answering from the cache (30 days; 1 day for a read that found nothing)',
			},
			{
				displayName: 'Website',
				name: 'website',
				type: 'string',
				default: '',
				placeholder: 'e.g. example.ro',
				description: 'A site to read instead of the one in the registry',
			},
		],
	},

	// Find by domain
	{
		displayName: 'Domain',
		name: 'domain',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. dedeman.ro',
		description: 'A website domain or URL',
		displayOptions: { show: { resource: ['company'], operation: ['findByDomain'] } },
	},
	simplify('company', ['findByDomain']),

	// Match a list
	{
		displayName: 'Company Name',
		name: 'matchName',
		type: 'string',
		default: '',
		placeholder: 'e.g. {{ $json.company }}',
		description: 'The company name of this item. Give at least one of name, CUI or domain.',
		displayOptions: { show: { resource: ['company'], operation: ['match'] } },
	},
	{
		displayName: 'CUI',
		name: 'matchCui',
		type: 'string',
		default: '',
		placeholder: 'e.g. {{ $json.vatNumber }}',
		description: 'The tax code of this item, if known. A valid CUI wins over name and domain.',
		displayOptions: { show: { resource: ['company'], operation: ['match'] } },
	},
	{
		displayName: 'Domain',
		name: 'matchDomain',
		type: 'string',
		default: '',
		placeholder: 'e.g. {{ $json.website }}',
		description: 'The website domain of this item, matched to the registry website field',
		displayOptions: { show: { resource: ['company'], operation: ['match'] } },
	},
	simplify('company', ['match']),
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: { show: { resource: ['company'], operation: ['match'] } },
		options: [
			{
				displayName: 'County',
				name: 'county',
				type: 'string',
				default: '',
				placeholder: 'e.g. {{ $json.county }}',
				description: 'A county hint for this item: companies there rank higher',
			},
			{
				displayName: 'Reference',
				name: 'ref',
				type: 'string',
				default: '',
				placeholder: 'e.g. crm-42',
				description: 'Your own ID for this item, echoed back unchanged',
			},
		],
	},
];

export const searchProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['search'] } },
		options: [
			{
				name: 'By CAEN Code or Topic',
				value: 'byCategory',
				description: 'Build a lead list by CAEN activity code or topic, newest registrations first',
				action: 'Search companies by CAEN code or topic',
			},
			{
				name: 'By Director',
				value: 'byDirector',
				description: 'Find companies by the name of a director or legal representative',
				action: 'Search companies by director',
			},
		],
		default: 'byCategory',
	},

	// By CAEN code or topic
	{
		displayName: 'CAEN Code or Topic',
		name: 'category',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 4321',
		description:
			'A CAEN code, several comma-separated (4321,4322), or a topic such as "software" or "cybersecurity". Rev.2 and Rev.3 codes both work; add r3 or r2 (4781r3) to mean one revision only.',
		displayOptions: { show: { resource: ['search'], operation: ['byCategory'] } },
	},
	{
		displayName: 'County',
		name: 'county',
		type: 'string',
		default: '',
		placeholder: 'e.g. Cluj',
		description: 'Narrow to one county, or several comma-separated (Cluj,Iasi). Empty: nationwide.',
		displayOptions: { show: { resource: ['search'], operation: ['byCategory'] } },
	},
	limit('search', ['byCategory']),
	simplify('search', ['byCategory']),
	splitIntoItems('search', ['byCategory']),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add filter',
		default: {},
		displayOptions: { show: { resource: ['search'], operation: ['byCategory'] } },
		options: [
			{
				displayName: 'Active Only',
				name: 'activeOnly',
				type: 'boolean',
				default: true,
				description:
					'Whether to drop firms that cannot be a lead: struck off, dissolved, in liquidation, bankrupt, insolvent, suspended or fiscally inactive',
			},
			{
				displayName: 'Has Website',
				name: 'hasWebsite',
				type: 'boolean',
				default: false,
				description: 'Whether to keep only companies with a website on file',
			},
			{
				displayName: 'Legal Form',
				name: 'legalForm',
				type: 'string',
				default: '',
				placeholder: 'e.g. SRL,SA',
				description: 'Keep one legal form or several comma-separated (SRL,SA = companies only)',
			},
			{
				displayName: 'Main Activity Only',
				name: 'mainActivityOnly',
				type: 'boolean',
				default: false,
				description:
					'Whether to keep only companies whose declared main activity is one of the codes (otherwise any authorised activity matches)',
			},
			{
				displayName: 'Max Employees',
				name: 'maxEmployees',
				type: 'number',
				typeOptions: { minValue: 0 },
				default: 0,
				description: 'Average headcount at most this, latest filing',
			},
			{
				displayName: 'Max Revenue (RON)',
				name: 'maxRevenue',
				type: 'number',
				typeOptions: { minValue: 0 },
				default: 0,
				description: 'Net turnover at most this many RON, latest filing',
			},
			{
				displayName: 'Min Employees',
				name: 'minEmployees',
				type: 'number',
				typeOptions: { minValue: 0 },
				default: 0,
				description: 'Average headcount at least this, latest filing',
			},
			{
				displayName: 'Min Revenue (RON)',
				name: 'minRevenue',
				type: 'number',
				typeOptions: { minValue: 0 },
				default: 0,
				description: 'Net turnover at least this many RON, latest filing',
			},
			{
				displayName: 'Registered Since',
				name: 'registeredSince',
				type: 'dateTime',
				default: '',
				description: 'Keep only companies registered on or after this date',
			},
			{
				displayName: 'Registered Until',
				name: 'registeredUntil',
				type: 'dateTime',
				default: '',
				description: 'Keep only companies registered on or before this date',
			},
			{
				displayName: 'Sort',
				name: 'sort',
				type: 'options',
				options: [
					{ name: 'Newest Registrations First', value: 'newest' },
					{ name: 'Revenue, Biggest First', value: 'revenue' },
					{ name: 'Headcount, Biggest First', value: 'employees' },
				],
				default: 'newest',
			},
			{
				displayName: 'VAT Payer',
				name: 'vatPayer',
				type: 'options',
				options: [
					{ name: 'Any', value: 'any' },
					{ name: 'VAT-Registered Only', value: 'yes' },
					{ name: 'Non-VAT Payers Only', value: 'no' },
				],
				default: 'any',
			},
		],
	},

	// By director
	{
		displayName: 'Director Name',
		name: 'name',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. pop maria',
		description:
			'Every word must be a whole word of the person name, in any order. The registry has no personal ID, so the same name can be several people.',
		displayOptions: { show: { resource: ['search'], operation: ['byDirector'] } },
	},
	limit('search', ['byDirector']),
	simplify('search', ['byDirector']),
	splitIntoItems('search', ['byDirector']),
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: { show: { resource: ['search'], operation: ['byDirector'] } },
		options: [
			{
				displayName: 'Match Word Prefixes',
				name: 'prefix',
				type: 'boolean',
				default: false,
				description: 'Whether to match each word as a prefix ("pop" also finds POPA, POPESCU)',
			},
		],
	},
];

export const financialProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['financial'] } },
		options: [
			{
				name: 'Get Ratios',
				value: 'getRatios',
				description:
					'Get margins, solvency and liquidity ratios, a 0-100 health score and peer percentiles',
				action: 'Get financial ratios',
			},
			{
				name: 'Get Statements',
				value: 'getStatements',
				description:
					'Get every annual financial statement on record (FY2008 onwards), newest year first',
				action: 'Get financial statements',
			},
		],
		default: 'getStatements',
	},
	cui('financial', ['getStatements', 'getRatios']),
];

export const watchProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['watch'] } },
		options: [
			{
				name: 'List',
				value: 'list',
				description: 'List your watches, each with what changed since the last poll',
				action: 'List watches',
			},
			{
				name: 'Remove',
				value: 'remove',
				description: 'Stop watching a company or a CAEN code',
				action: 'Stop watching a company or CAEN code',
			},
			{
				name: 'Add',
				value: 'add',
				description: 'Watch companies or a CAEN code for changes',
				action: 'Watch companies or a CAEN code',
			},
		],
		default: 'list',
	},
	{
		displayName: 'Watch Type',
		name: 'kind',
		type: 'options',
		options: [
			{ name: 'Company', value: 'company' },
			{ name: 'CAEN Code', value: 'caen' },
		],
		default: 'company',
		displayOptions: { show: { resource: ['watch'], operation: ['add', 'remove'] } },
	},
	{
		displayName: 'CUIs',
		name: 'cuis',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 14399840, RO2816464',
		description: 'One CUI, or several separated by commas',
		displayOptions: { show: { resource: ['watch'], operation: ['add'], kind: ['company'] } },
	},
	{
		displayName: 'CUI',
		name: 'target',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 14399840',
		description: 'The CUI to stop watching',
		displayOptions: { show: { resource: ['watch'], operation: ['remove'], kind: ['company'] } },
	},
	{
		displayName: 'CAEN Code',
		name: 'code',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 4321',
		description: 'A CAEN code (watching also takes a topic such as "software")',
		displayOptions: { show: { resource: ['watch'], operation: ['add', 'remove'], kind: ['caen'] } },
	},
	{
		displayName: 'County',
		name: 'county',
		type: 'string',
		default: '',
		placeholder: 'e.g. Cluj',
		description: 'The county of the CAEN watch. Empty: nationwide.',
		displayOptions: { show: { resource: ['watch'], operation: ['add', 'remove'], kind: ['caen'] } },
	},
	splitIntoItems('watch', ['list']),
];
