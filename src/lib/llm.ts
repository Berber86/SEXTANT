import { z } from 'zod';

export const providerSchema=z.enum(['openai','anthropic']);
export const llmInputSchema=z.object({
  provider:providerSchema,
  model:z.string().trim().min(1).max(120).regex(/^[\w./:-]+$/,'Некорректное имя модели.'),
  apiKey:z.string().max(4096).optional().default(''),
});
export const turnSchema=z.object({question:z.string().trim().min(4).max(240)});
export type LLMProvider=z.infer<typeof providerSchema>;

export function resolveApiKey(provider:LLMProvider,provided:string){
  const key=provided.trim()||(provider==='openai'?process.env.OPENAI_API_KEY:process.env.ANTHROPIC_API_KEY)||'';
  if(!key)throw new Error('Для выбранного провайдера нужен API-ключ. Добавь его в настройки LLM.');
  return key;
}

export async function completeJSON(input:{provider:LLMProvider;model:string;apiKey:string;system:string;prompt:string;maxTokens?:number}):Promise<string>{
  const endpoint=input.provider==='openai'?'https://api.openai.com/v1/chat/completions':'https://api.anthropic.com/v1/messages';
  const headers:Record<string,string>={'Content-Type':'application/json'};
  let body:Record<string,unknown>;
  if(input.provider==='openai'){
    headers.Authorization=`Bearer ${input.apiKey}`;
    body={model:input.model,temperature:0.55,max_tokens:input.maxTokens??350,response_format:{type:'json_object'},messages:[{role:'system',content:input.system},{role:'user',content:input.prompt}]};
  }else{
    headers['x-api-key']=input.apiKey;
    headers['anthropic-version']='2023-06-01';
    body={model:input.model,temperature:0.55,max_tokens:input.maxTokens??350,system:input.system,messages:[{role:'user',content:input.prompt}]};
  }
  let response:Response;
  try{
    response=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(45000)});
  }catch{
    throw new Error('Не удалось связаться с LLM-провайдером. Проверь соединение и повтори попытку.');
  }
  if(!response.ok){
    if(response.status===401||response.status===403)throw new Error('Провайдер отклонил ключ. Проверь API-ключ и права доступа.');
    if(response.status===429)throw new Error('У провайдера закончился лимит или превышен темп запросов. Проверь баланс и лимиты.');
    if(response.status===400)throw new Error('Провайдер не принял модель или параметры. Проверь выбранную модель.');
    throw new Error(`Ошибка LLM-провайдера (${response.status}). Попробуй ещё раз.`);
  }
  const payload=await response.json() as {choices?:Array<{message?:{content?:string|null}}>;content?:Array<{type?:string;text?:string}>};
  const text=input.provider==='openai'?payload.choices?.[0]?.message?.content:payload.content?.find(item=>item.type==='text')?.text;
  if(!text)throw new Error('Провайдер вернул пустой ответ. Повтори попытку.');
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
    throw new Error('Не удалось разобрать ответ модели. Нажми «Повторить» — реплика не потеряется.');
  }
}
