export const settingsStorageKey = 'apiSettings';

export const serviceConfigurations = {
    local: {
        ollama: {
            serviceName: 'Ollama',
            requiredFields: ['localMultimodalModel'],
            labels: {
                localMultimodalModel: 'Ollama Model Name',
            },
            messageTemplate: '[FIELD_LABEL] is missing. Please configure in Options page.',
            speechTemplate: 'Local API settings missing.'
        },
        lmstudio: {
            serviceName: 'LM Studio',
            requiredFields: ['lmstudioModelName'],
            labels: {
                lmstudioModelName: 'LM Studio Model Name',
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
        'gemini-direct': {
            serviceName: 'Gemini',
            requiredFields: ['cloudApiKey', 'cloudModelName'],
            labels: {
                cloudApiKey: 'Gemini API Key',
                cloudModelName: 'Gemini Model Name',
            },
            messageTemplate: '[FIELD_LABEL] is missing. Please configure in Options page.',
            speechTemplate: '[SERVICE_NAME] settings missing: [FIELD_LABEL].'
        },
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
    localMultimodalModel: 'gemma3:4b',
    lmstudioModelName: 'google/gemma-3-4b',

    cloudProvider: 'gemini',
    cloudApiMethod: 'direct',
    cloudModelName: 'gemini-2.5-flash',
    cloudApiKey: '',
    openRouterApiKey: '',
    openRouterModelName: '',

    cloudProxyUrl: '',
    gcpApiKey: '',

};
