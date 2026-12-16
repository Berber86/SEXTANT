import { z } from 'zod';
import { PROVIDERS, type LLMProvider } from '@/lib/llm-client';

export const providerSchema=z.enum(['hydra','openrouter','routerai']);
export const llmInputSchema=z.object({
  provider:providerSchema,
  model:z.string().trim().min(1).max(120).regex(/^[\w./:-]+$/,'Некорректное имя модели.'),
  apiKey:z.string().max(4096).optional().default(''),
});
export const turnSchema=z.object({question:z.string().trim().min(4).max(240)});

export class LLMProviderError extends Error{
  constructor(message:string,readonly diagnostics:string[]){super(message);this.name='LLMProviderError';}
}
export function llmErrorBody(error:unknown,fallback:string){
  if(error instanceof LLMProviderError)return {error:error.message,diagnostics:error.diagnostics};
  return {error:error instanceof Error?error.message:fallback};
}

function safeDetail(value:unknown,apiKey:string){
  let text=typeof value==='string'?value:JSON.stringify(value??'');
  text=text.replaceAll(apiKey,'[ключ скрыт]')
    .replace(/Bearer\s+[^\s"']+/gi,'Bearer [скрыт]')
    .replace(/(?:sk-ant-|sk-or-v1-|sk-)[A-Za-z0-9_-]{12,}/g,'[ключ скрыт]')
    .replace(/\s+/g,' ').trim();
  return text.slice(0,700);
}

export function resolveApiKey(provider:LLMProvider,provided:string){
  let key=provided.trim()||process.env[PROVIDERS[provider].envKey]||'';
  if(provider==='hydra'&&key.endsWith('$$'))key=key.slice(0,-2).trim();
  if(!key)throw new Error(`Для ${PROVIDERS[provider].label} нужен API-ключ. Добавь его в настройки LLM.`);
  return key;
}

function textFromContent(content:unknown):string{
  if(typeof content==='string')return content.trim();
  if(Array.isArray(content))return content.map(part=>{
    if(typeof part==='string')return part;
    if(part&&typeof part==='object'&&'text' in part&&typeof (part as {text?:unknown}).text==='string')return (part as {text:string}).text;
    return '';
  }).filter(Boolean).join('\n').trim();
  return '';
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
  const started=Date.now();
  let response:Response;
  let compatibilityFallback=false;
  try{
    response=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(45000)});
    // Some OpenAI-compatible catalog models reject response_format. CAD uses
    // a prompt-constrained JSON request as its final compatibility fallback.
    if(response.status===400){
      compatibilityFallback=true;
      response=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({model:input.model,temperature:0.55,max_tokens:input.maxTokens??350,messages}),cache:'no-store',signal:AbortSignal.timeout(45000)});
    }
  }catch(error){
    const reason=error instanceof Error&&error.name==='TimeoutError'?'таймаут 45 секунд':'ошибка сети';
    const details=[`Провайдер: ${provider.label} (${input.provider})`,`Модель: ${input.model}`,`Endpoint: ${endpoint}`,`Время до ошибки: ${Date.now()-started} мс`,`Причина: ${reason}`];
    console.error('[SEXTANT LLM]',JSON.stringify({provider:input.provider,model:input.model,elapsedMs:Date.now()-started,reason}));
    throw new LLMProviderError(`Не удалось получить ответ от ${provider.label}: ${reason}.`,details);
  }

  const requestId=response.headers.get('x-request-id')||response.headers.get('request-id')||response.headers.get('x-openrouter-id')||'';
  const elapsed=Date.now()-started;
  const rawBody=await response.text();
  let payload:Record<string,unknown>={};
  try{payload=JSON.parse(rawBody) as Record<string,unknown>;}catch{}
  const providerError=payload.error&&typeof payload.error==='object'?(payload.error as Record<string,unknown>).message:payload.message;
  if(!response.ok){
    const publicMessage=typeof providerError==='string'?safeDetail(providerError,input.apiKey):`HTTP ${response.status}`;
    const details=[`Провайдер: ${provider.label} (${input.provider})`,`Модель: ${input.model}`,`HTTP: ${response.status}`,`Время ответа: ${elapsed} мс`,...(requestId?[`Request ID: ${requestId}`]:[]),...(compatibilityFallback?['Повтор без response_format: да']:[]),`Ответ провайдера: ${publicMessage||'тело ответа без читаемого описания ошибки'}`];
    console.error('[SEXTANT LLM]',JSON.stringify({provider:input.provider,model:input.model,status:response.status,elapsedMs:elapsed,requestId:requestId||undefined}));
    const message=response.status===401||response.status===403?'Провайдер отклонил ключ или права доступа.':response.status===429?'Провайдер сообщил о лимите или слишком частых запросах.':response.status===400?'Провайдер не принял модель или параметры запроса.':`Провайдер вернул HTTP ${response.status}.`;
    throw new LLMProviderError(message,details);
  }

  const choices=Array.isArray(payload.choices)?payload.choices as Array<Record<string,unknown>>:[];
  const choice=choices[0]??{};
  const message=choice.message&&typeof choice.message==='object'?choice.message as Record<string,unknown>:{};
  const text=textFromContent(message.content);
  if(!text){
    const content=message.content;
    const contentShape=Array.isArray(content)?`array(${content.map(part=>part&&typeof part==='object'?'text'in part?'text':'other':typeof part).join(',')})`:content===null?'null':typeof content;
    const fields=Object.keys(message).join(', ')||'нет message';
    const finish=String(choice.finish_reason??'не указан');
    const refusal=typeof message.refusal==='string'?safeDetail(message.refusal,input.apiKey):'';
    const details=[`Провайдер: ${provider.label} (${input.provider})`,`Модель: ${input.model}`,`HTTP: ${response.status}`,`Время ответа: ${elapsed} мс`,`Ответов choices: ${choices.length}`,`finish_reason: ${finish}`,`Тип message.content: ${contentShape}`,`Поля message: ${fields}`,...(requestId?[`Request ID: ${requestId}`]:[]),...(refusal?[`Отказ модели: ${refusal}`]:[]),...(compatibilityFallback?['Повтор без response_format: да']:[])];
    console.error('[SEXTANT LLM] empty content',JSON.stringify({provider:input.provider,model:input.model,status:response.status,elapsedMs:elapsed,requestId:requestId||undefined,choices:choices.length,finishReason:finish,contentShape,messageFields:fields}));
    throw new LLMProviderError('Провайдер принял запрос, но не вернул текст ответа.',details);
  }
  return text;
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
