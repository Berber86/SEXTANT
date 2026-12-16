import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SPHERES, type SphereId } from '@/lib/assessment';
import { completeJSON, llmInputSchema, parseJSON, resolveApiKey } from '@/lib/llm';

export const runtime='nodejs';
const sphereSchema=z.enum(SPHERES.map(item=>item.id) as [SphereId,...SphereId[]]);
const historySchema=z.array(z.object({question:z.string().max(240),answer:z.string().trim().min(1).max(800)})).length(10);
const requestSchema=llmInputSchema.extend({history:historySchema,strongSphere:sphereSchema,weakSphere:sphereSchema,strongScore:z.number().min(1).max(10),weakScore:z.number().min(1).max(10)});
const outputSchema=z.object({strengthSummary:z.string().trim().min(2).max(240),frictionQuote:z.string().trim().min(1).max(300)});
const banned=/диагноз|саботаж|дефект|вторичн\w+ выгод|травм\w+|манипуляц|системн\w+ поломк/i;

export async function POST(request:Request){
  try{
    const body=requestSchema.parse(await request.json());
    const strong=SPHERES.find(item=>item.id===body.strongSphere)!;
    const weak=SPHERES.find(item=>item.id===body.weakSphere)!;
    const strongAnswers=body.history.slice(0,5).map(turn=>turn.answer);
    const weakAnswers=body.history.slice(5).map(turn=>turn.answer);
    const system='Ты — Второй пилот SEXTANT. Подведи сухой, короткий итог на словах человека, без психологии и оценок. Никаких диагнозов, причин, ярлыков, морали и рекомендаций. Не утверждай ничего, чего человек сам не сказал. strengthSummary — короткая выжимка конкретной форы, собранная из слов и фактов пользователя. frictionQuote — дословная подстрока из ответов пользователя по слабой сфере; не перефразируй её. Если подходящей формулировки нет, выбери ближайшую дословную фразу. Ответь только валидным JSON: {"strengthSummary":"...","frictionQuote":"..."}.';
    const prompt=JSON.stringify({strongSphere:strong.label,weakSphere:weak.label,strongAnswers,weakAnswers,requestedFormat:`По ${strong.label}: опора — кратко и конкретно. По ${weak.label}: точка трения — дословная цитата. Причин не ищем.`});
    const key=resolveApiKey(body.provider,body.apiKey);
    const raw=await completeJSON({provider:body.provider,model:body.model,apiKey:key,system,prompt,maxTokens:300});
    const parsed=parseJSON(raw,outputSchema);
    const strengthSummary=banned.test(parsed.strengthSummary)?strongAnswers[strongAnswers.length-1].slice(0,220):parsed.strengthSummary;
    const exactWeakQuote=weakAnswers.find(answer=>answer.includes(parsed.frictionQuote));
    const frictionQuote=exactWeakQuote?parsed.frictionQuote:weakAnswers[weakAnswers.length-1].slice(0,220);
    return NextResponse.json({strengthSphere:body.strongSphere,weakSphere:body.weakSphere,strengthSummary,frictionQuote});
  }catch(error){
    const message=error instanceof Error?error.message:'Не удалось собрать сухой итог.';
    return NextResponse.json({error:message},{status:error instanceof z.ZodError?400:502});
  }
}
