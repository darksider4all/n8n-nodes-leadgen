import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class LeadgenApi implements ICredentialType {
	name = 'leadgenApi';

	displayName = 'Leadgen API';

	icon: Icon = { light: 'file:../icons/leadgen.svg', dark: 'file:../icons/leadgen.dark.svg' };

	documentationUrl =
		'https://github.com/darksider4all/n8n-nodes-leadgen?tab=readme-ov-file#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Your Leadgen API key. A free key (an email address, no payment) gives 50 lookups a day: https://leadgen.adrianhomelab.com/start?src=n8n',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
			qs: {
				src: 'n8n',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://leadgen-api.adrianhomelab.com',
			url: '/usage',
			method: 'GET',
			qs: {
				src: 'n8n',
			},
		},
	};
}
