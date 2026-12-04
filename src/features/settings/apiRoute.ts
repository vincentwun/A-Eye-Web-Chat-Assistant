export const settingsStorageKey = 'apiSettings';

export const serviceConfigurations = {
    local: {
        ollama: {
            serviceName: 'Ollama',
            requiredFields: ['localMultimodalModel'],
            labels: {
                localMultimodalModel: 'Model Name',
            },
            messageTemplate: '[FIELD_LABEL] is missing. Please configure in Options page.',
            speechTemplate: 'Local API settings missing.'
        },
        lmstudio: {
            serviceName: 'LM Studio',
            requiredFields: ['lmstudioModelName'],
            labels: {
                lmstudioModelName: 'Model Name',
            },
            messageTemplate: '[FIELD_LABEL] is missing. Please configure in Options page.',
            speechTemplate: 'Local API settings missing.'
        },
        'gemini-nano': {
            serviceName: 'Gemini Nano',
            requiredFields: [],
            labels: {},
            messageTemplate: 'Gemini Nano is selected and requires no further configuration.',
            speechTemplate: 'Gemini Nano selected.'
        }
    },
    cloud: {
        'gemini-proxy': {
            serviceName: 'Vertex AI (GCP)',
            requiredFields: ['cloudProxyUrl', 'gcpApiKey', 'cloudModelName'],
            labels: {
                cloudProxyUrl: 'API Gateway Endpoint',
                gcpApiKey: 'GCP API Key',
                cloudModelName: 'Gemini Model Name',
            },
            messageTemplate: '[FIELD_LABEL] is missing. Please configure in Options page.',
            speechTemplate: '[SERVICE_NAME] settings missing: [FIELD_LABEL].'
        },
        cloudflare: {
            serviceName: 'Cloudflare Workers AI',
            requiredFields: ['cloudflareAuthToken', 'cloudflareAccountId', 'cloudflareModelName'],
            labels: { cloudflareAuthToken: 'Cloudflare Auth Token', cloudflareAccountId: 'Cloudflare Account ID', cloudflareModelName: 'Cloudflare Model ID' },
            messageTemplate: '[FIELD_LABEL] is missing. Please configure in Options page.',
            speechTemplate: '[SERVICE_NAME] settings missing: [FIELD_LABEL].'
        },
        openrouter: {
            serviceName: 'OpenRouter',
            requiredFields: ['openRouterApiKey', 'openRouterModelName'],
            labels: { openRouterApiKey: 'OpenRouter API Key', openRouterModelName: 'OpenRouter Model ID' },
            messageTemplate: '[FIELD_LABEL] is missing. Please configure in Options page.',
            speechTemplate: '[SERVICE_NAME] settings missing: [FIELD_LABEL].'
        },
    }
};

export const defaultApiSettings = {
    activeApiMode: 'cloud',

    localApiMode: 'ollama',
    ollamaApiUrl: 'http://localhost:11434',
    localMultimodalModel: 'gemma4:e2b',
    lmstudioModelName: 'google/gemma-4-e2b-qat',

    cloudProvider: 'openrouter',
    cloudApiMethod: 'proxy',
    cloudModelName: 'gemini-2.5-flash',
    openRouterApiKey: '',
    openRouterModelName: 'nvidia/nemotron-3.5-super-vl:free',
    cloudflareAuthToken: '',
    cloudflareAccountId: '',
    cloudflareModelName: '@cf/google/gemma-4-26b-a4b-it',

    cloudProxyUrl: '',
    gcpApiKey: '',

};
