export type LLMProvider='hydra'|'openrouter'|'routerai';
export type LLMClientSettings={provider:LLMProvider;model:string;keys:Record<LLMProvider,string>};
export const DEFAULT_SETTINGS:LLMClientSettings={provider:'hydra',model:'grok-4.7',keys:{hydra:'',openrouter:'',routerai:''}};
export const SETTINGS_STORAGE_KEY='sextant.llm-settings.v1';

// Provider IDs, OpenAI-compatible base URLs, defaults, and model choices mirror
// the provider catalog in Berber86/CAD (llm_parser.py: PROVIDERS_CATALOG).
export const PROVIDERS:Record<LLMProvider,{label:string;baseUrl:string;defaultModel:string;envKey:string}>={
  hydra:{label:'Hydra AI',baseUrl:'https://api.hydraai.ru/v1',defaultModel:'grok-4.7',envKey:'HYDRA_API_KEY'},
  openrouter:{label:'OpenRouter',baseUrl:'https://openrouter.ai/api/v1',defaultModel:'nvidia/nemotron-3.5-super-vl:free',envKey:'OPENROUTER_API_KEY'},
  routerai:{label:'RouterAI',baseUrl:'https://routerai.ru/api/v1',defaultModel:'x-ai/grok-4.7',envKey:'ROUTERAI_API_KEY'},
};

export const MODEL_SUGGESTIONS:Record<LLMProvider,string[]>={
  hydra:[
    'grok-4.7','gpt-6-luna','claude-haiku-5.5','minimax-m3.1-flash','pro/glm-5.3-flash',
    'gpt-5.6-luna','pro/deepseek-v4.1-flash-1017','gpt-5.4-nano','cheap/gpt-6.1-terra',
    'gemini-3.1-flash-lite','gpt-5-mini','gemini-3.5-flash-lite','cheap/gpt-6.1-sol',
    'gemini-3-flash','gemini-3.8-flash','gpt-5.4-mini','gpt-6.1-terra','gpt-5.1','gpt-6-sol',
    'gpt-6.1-sol','gpt-6.2-sol','claude-sonnet-5','claude-sonnet-5.5','gemini-3.1-pro',
    'gpt-5.6-terra','gpt-5.2','gpt-5.3-codex','gpt-5.4','claude-opus-5.5','gpt-5.5',
    'gpt-5.6-sol','gpt-6.2-astra','gpt-6-astra',
  ],
  openrouter:[
    'nvidia/nemotron-3.5-super-vl:free','nvidia/nemotron-3-super-120b-a12b:free',
    'nvidia/nemotron-3-nano-30b-a3b:free','stepfun/step-3.5-flash:free',
    'z-ai/glm-4.5-air:free','arcee-ai/trinity-large-preview:free','mistralai/devstral-2512:free',
  ],
  routerai:['x-ai/grok-4.7','x-ai/grok-4.6','typesafe/jev-1.14','microsoft/microsoft-decision-1.1'],
};
