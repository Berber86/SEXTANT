export type LLMProvider='openai'|'anthropic';
export type LLMClientSettings={provider:LLMProvider;model:string;keys:{openai:string;anthropic:string}};
export const DEFAULT_SETTINGS:LLMClientSettings={provider:'openai',model:'gpt-4o-mini',keys:{openai:'',anthropic:''}};
export const SETTINGS_STORAGE_KEY='sextant.llm-settings.v1';
export const MODEL_SUGGESTIONS:Record<LLMProvider,string[]>={
  openai:['gpt-4o-mini','gpt-4.1-mini','gpt-4o'],
  anthropic:['claude-3-5-haiku-latest','claude-3-7-sonnet-latest','claude-sonnet-4-5'],
};
