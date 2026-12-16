import { z } from 'zod';
import { PROVIDERS, type LLMProvider } from '@/lib/llm-client';

export const providerSchema=z.enum(['hydra','openrouter','routerai']);
export const llmInputSchema=z.object({
  provider:providerSchema,
  model:z.string().trim().min(1).max(120).regex(/^[\w./:-]+$/,'Некорректное имя модели.'),
  apiKey:z.string().max(4096).optional().default(''),
});
export const turnSchema=z.object({question:z.string().trim().min(4).max(240)});

export function resolveApiKey(provider:LLMProvider,provided:string){
  let key=provided.trim()||process.env[PROVIDERS[provider].envKey]||'';
  if(provider==='hydra'&&key.endsWith('$$'))key=key.slice(0,-2).trim();
  if(!key)throw new Error(`Для ${PROVIDERS[provider].label} нужен API-ключ. Добавь его в настройки LLM.`);
  return key;
}

export async function completeJSON(input:{provider:LLMProvider;model:string;apiKey:string;system:string;prompt:string;maxTokens?:number}):Promise<string>{
  const provider=PROVIDERS[input.provider];
  const endpoint=`${provider.baseUrl}/chat/completions`;
  const headers:Record<string,string>={'Content-Type':'application/json',Authorization:`Bearer ${input.apiKey}`};
  if(input.provider==='openrouter'){
    headers['HTTP-Referer']='https://sextant-audit.vercel.app';
    headers['X-Title']='SEXTANT';
  }
  const system=`${input.system}\n\nВерни только один корректный JSON-объект без Markdown и пояснений.`;
  const messages=[{role:'system',content:system},{role:'user',content:input.prompt}];
  const body={model:input.model,temperature:0.55,max_tokens:input.maxTokens??350,response_format:{type:'json_object'},messages};
  const request=async(payload:Record<string,unknown>)=>fetch(endpoint,{method:'POST',headers,body:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(45000)});
  let response:Response;
  try{
    response=await request(body);
    // Some OpenAI-compatible catalog models reject response_format. CAD uses
    // a prompt-constrained JSON request as its final compatibility fallback.
    if(response.status===400)response=await request({model:input.model,temperature:0.55,max_tokens:input.maxTokens??350,messages});
  }catch{
    throw new Error(`Не удалось связаться с ${provider.label}. Проверь соединение и повтори попытку.`);
  }
  if(!response.ok){
    if(response.status===401||response.status===403)throw new Error(`${provider.label} отклонил ключ. Проверь API-ключ и права доступа.`);
    if(response.status===429)throw new Error(`У ${provider.label} закончился лимит или превышен темп запросов. Проверь баланс и лимиты.`);
    if(response.status===400)throw new Error(`${provider.label} не принял модель или параметры. Проверь выбранную модель.`);
    throw new Error(`Ошибка ${provider.label} (${response.status}). Попробуй ещё раз.`);
  }
  const payload=await response.json() as {choices?:Array<{message?:{content?:string|null}}>;error?:{message?:string}};
  const text=payload.choices?.[0]?.message?.content;
  if(!text)throw new Error(`${provider.label} вернул пустой ответ. Повтори попытку.`);
  return text.trim();
}

export function parseJSON<T>(text:string,schema:z.ZodType<T>):T{
  const clean=text.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim();
  try{return schema.parse(JSON.parse(clean));}catch{
    const start=clean.indexOf('{');
    const end=clean.lastIndexOf('}');
    if(start>=0&&end>start){
      try{return schema.parse(JSON.parse(clean.slice(start,end+1)));}catch{}
    }
    throw new Error('Не удалось разобрать ответ модели. Нажми «Повторить» — реплика не потеряна.');
  }
}
