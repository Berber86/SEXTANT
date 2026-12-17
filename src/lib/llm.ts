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
  // OpenRouter reasoning models spend max_tokens on hidden reasoning as well as
  // the visible answer. A tiny per-turn cap can therefore yield HTTP 200 with
  // finish_reason=length and content=null. Cap reasoning separately and leave
  // enough room for the actual JSON answer.
  const maxTokens=input.provider==='openrouter'?Math.max(input.maxTokens??350,1024):(input.maxTokens??350);
  const body:Record<string,unknown>={model:input.model,temperature:0.55,max_tokens:maxTokens,response_format:{type:'json_object'},messages};
  if(input.provider==='openrouter')body.reasoning={max_tokens:160,exclude:true};
  const started=Date.now();
  let response:Response;
  let compatibilityFallback=false;
  let reasoningFallback=false;
  const send=async(payload:Record<string,unknown>)=>fetch(endpoint,{method:'POST',headers,body:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(45000)});
  try{
    response=await send(body);
    // Some OpenAI-compatible catalog models reject response_format. CAD uses
    // a prompt-constrained JSON request as its final compatibility fallback.
    if(response.status===400){
      compatibilityFallback=true;
      const withoutFormat={...body};delete withoutFormat.response_format;
      response=await send(withoutFormat);
      // A few OpenRouter models don't accept the optional reasoning control.
      if(response.status===400&&'reasoning' in withoutFormat){
        reasoningFallback=true;delete withoutFormat.reasoning;
        response=await send(withoutFormat);
      }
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
  const errorObject=payload.error&&typeof payload.error==='object'?payload.error as Record<string,unknown>:null;
  const providerError=errorObject?.message??(typeof payload.error==='string'?payload.error:payload.message??payload.detail??payload.error_description);
  if(!response.ok){
    const publicMessage=typeof providerError==='string'?safeDetail(providerError,input.apiKey):`HTTP ${response.status}`;
    const details=[`Провайдер: ${provider.label} (${input.provider})`,`Модель: ${input.model}`,`HTTP: ${response.status}`,`Время ответа: ${elapsed} мс`,`Лимит вывода: ${maxTokens} токенов`,...(requestId?[`Request ID: ${requestId}`]:[]),...(compatibilityFallback?['Повтор без response_format: да']:[]),...(reasoningFallback?['Повтор без reasoning-параметра: да']:[]),`Ответ провайдера: ${publicMessage||'тело ответа без читаемого описания ошибки'}`];
    console.error('[SEXTANT LLM]',JSON.stringify({provider:input.provider,model:input.model,status:response.status,elapsedMs:elapsed,requestId:requestId||undefined}));
    const message=response.status===401||response.status===403?'Провайдер отклонил ключ или права доступа.':response.status===402?'Провайдер сообщил о платёжном ограничении: проверь баланс, статус оплаты и доступ к выбранной модели.':response.status===429?'Провайдер сообщил о лимите или слишком частых запросах.':response.status===400?'Провайдер не принял модель или параметры запроса.':`Провайдер вернул HTTP ${response.status}.`;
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
    const reasoningPresent='reasoning' in message||'reasoning_details' in message;
    const usage=payload.usage&&typeof payload.usage==='object'?payload.usage as Record<string,unknown>:{};
    const completionDetails=usage.completion_tokens_details&&typeof usage.completion_tokens_details==='object'?usage.completion_tokens_details as Record<string,unknown>:{};
    const reasoningTokens=completionDetails.reasoning_tokens;
    const details=[`Провайдер: ${provider.label} (${input.provider})`,`Модель: ${input.model}`,`HTTP: ${response.status}`,`Время ответа: ${elapsed} мс`,`Лимит вывода запроса: ${maxTokens} токенов`,...(input.provider==='openrouter'?['Лимит reasoning: 160 токенов (OpenRouter)']:[]),`Ответов choices: ${choices.length}`,`finish_reason: ${finish}`,`Тип message.content: ${contentShape}`,`Поля message: ${fields}`,...(typeof usage.completion_tokens==='number'?[`completion_tokens: ${usage.completion_tokens}`]:[]),...(typeof reasoningTokens==='number'?[`reasoning_tokens: ${reasoningTokens}`]:[]),...(requestId?[`Request ID: ${requestId}`]:[]),...(reasoningPresent?['Поле reasoning получено, но скрытая цепочка рассуждений не выводится.']:[]),...(refusal?[`Отказ модели: ${refusal}`]:[]),...(compatibilityFallback?['Повтор без response_format: да']:[]),...(reasoningFallback?['Повтор без reasoning-параметра: да']:[])];
    console.error('[SEXTANT LLM] empty content',JSON.stringify({provider:input.provider,model:input.model,status:response.status,elapsedMs:elapsed,requestId:requestId||undefined,choices:choices.length,finishReason:finish,contentShape,messageFields:fields,maxTokens,reasoningTokens:typeof reasoningTokens==='number'?reasoningTokens:undefined,reasoningPresent}));
    const userMessage=finish==='length'&&reasoningPresent?'Модель израсходовала лимит генерации на reasoning и не успела сформировать ответ. Нажми «Повторить»: лимит OpenRouter увеличен, а reasoning ограничен.':'Провайдер принял запрос, но не вернул текст ответа.';
    throw new LLMProviderError(userMessage,details);
  }
  return text;
}

export function parseJSON<T>(text:string,schema:z.ZodType<T>):T{
  const clean=text.replace(/^\uFEFF/,'').replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim();
  const candidates=[clean];
  let start=-1,depth=0,inString=false,escaped=false;
  for(let index=0;index<clean.length;index++){
    const character=clean[index];
    if(start<0){if(character==='{'){start=index;depth=1;}continue;}
    if(inString){if(escaped)escaped=false;else if(character==='\\')escaped=true;else if(character==='"')inString=false;continue;}
    if(character==='"'){inString=true;continue;}
    if(character==='{')depth++;
    else if(character==='}'&&--depth===0){candidates.push(clean.slice(start,index+1));break;}
  }
  let syntaxFailure=false;
  const schemaIssues:string[]=[];
  for(const candidate of candidates){
    let value:unknown;
    try{value=JSON.parse(candidate);}catch{syntaxFailure=true;continue;}
    for(let nested=0;nested<2&&typeof value==='string';nested++){
      try{value=JSON.parse(value);}catch{break;}
    }
    const result=schema.safeParse(value);
    if(result.success)return result.data;
    schemaIssues.push(...result.error.issues.slice(0,5).map(issue=>`${issue.path.length?issue.path.join('.'):'root'}: ${issue.message}`));
  }
  if(schemaIssues.length)throw new Error(`Ответ модели не совпал с ожидаемой структурой (${[...new Set(schemaIssues)].join('; ')}).`);
  throw new Error(syntaxFailure?'Ответ модели содержит незавершённый или некорректный JSON.':'Ответ модели не содержит JSON-объекта.');
}
