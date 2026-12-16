import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SPHERES, type SphereId } from '@/lib/assessment';
import { completeJSON, llmErrorBody, llmInputSchema, parseJSON, resolveApiKey } from '@/lib/llm';
import { persistDeepAudit } from '@/lib/persist';

export const runtime='nodejs';
const sphereSchema=z.enum(SPHERES.map(item=>item.id) as [SphereId,...SphereId[]]);
const historySchema=z.array(z.object({question:z.string().max(240),answer:z.string().trim().min(1).max(800)})).min(2).max(3);
const requestSchema=llmInputSchema.extend({sessionStep:z.literal('Step 4'),history:historySchema,strongSphere:sphereSchema,weakSphere:sphereSchema,strongScore:z.number().min(1).max(10),weakScore:z.number().min(1).max(10),strongSummary:z.string().max(240),frictionQuote:z.string().max(300),userId:z.string().uuid().optional()});
const actionSchema=z.object({action:z.string().trim().min(8).max(240),durationSeconds:z.literal(15)});
const fallbackActions:Record<SphereId,{action:string;durationSeconds:number}>={
  BODY:{action:'Мягко потянись вверх и удерживай удобное положение 15 секунд.',durationSeconds:15},
  MONEY:{action:'Открой банковское приложение, спокойно посмотри на баланс 15 секунд и закрой. Ничего не переводи и не меняй.',durationSeconds:15},
  INFO:{action:'Положи телефон экраном вниз и оставь его так ровно 15 секунд.',durationSeconds:15},
  HOME:{action:'Возьми один ненужный предмет со стола и положи его в мусор.',durationSeconds:15},
  JOY:{action:'Возьми ближайший лист и спокойно рисуй на нём любые линии 15 секунд.',durationSeconds:15},
  ROUTINE:{action:'Налей стакан воды и спокойно подержи его в руках 15 секунд.',durationSeconds:15},
  RELATIONS:{action:'Открой переписку с близким человеком и отправь короткое «Привет, как ты?».',durationSeconds:15},
  SEX_CRISIS:{action:'Поставь обе стопы на пол, один раз медленно выдохни и расслабь плечи.',durationSeconds:15},
  PURPOSE:{action:'Возьми предмет, связанный с важным для тебя делом, и положи его на видное место.',durationSeconds:15},
  CAREER:{action:'Открой список рабочих задач и отметь один уже завершённый пункт.',durationSeconds:15},
  TRIBE:{action:'Отправь одному своему человеку короткое сообщение: «Привет, вспомнил(а) о тебе».',durationSeconds:15},
  SOLITUDE:{action:'Сними наушники, положи телефон экраном вниз и побудь в тишине 15 секунд.',durationSeconds:15},
};
const mentalTask=/подумай|подумать|запиши|записать|составь план|проанализируй|представь|вспомни|реши для себя|понаблюдай за мыслями/i;
const unsafeTask=/переведи деньги|оплати|купи|возьми кредит|отправь пароль|прими лекарств|сделай инъекц|выпей алкоголь|причини себе вред/i;

export async function POST(request:Request){
  try{
    const body=requestSchema.parse(await request.json());
    const weak=SPHERES.find(item=>item.id===body.weakSphere)!;
    const system='Ты — Второй пилот SEXTANT. ТЕКУЩИЙ ШАГ СЕССИИ: Step 4 — итоговая карточка зафиксирована, диалог завершён. Не задавай никаких вопросов и не продолжай диалог. Придумай один безопасный, очень маленький физический шаг в слабой сфере, который длится ровно 15 секунд. Он должен быть конкретным, выполнимым сразу и не требовать подготовки, покупок, оценки себя или усилий над другими. Никаких ментальных заданий, планирования, ведения заметок, опасных действий или интимных действий. Для денег запрещены переводы и финансовые изменения. Для отношений/стаи не проси раскрывать секреты или оказывать давление. Ответ только JSON: {"action":"...","durationSeconds":15}.';
    const prompt=JSON.stringify({weakSphere:weak.label,score:body.weakScore,frictionQuote:body.frictionQuote,strongSphere:SPHERES.find(item=>item.id===body.strongSphere)?.label,strongSummary:body.strongSummary,dialogue:body.history,request:'Дай разведку боем, а не задачу на исправление жизни. Не объясняй причин и не добавляй оценок.'});
    const key=resolveApiKey(body.provider,body.apiKey);
    const raw=await completeJSON({provider:body.provider,model:body.model,apiKey:key,system,prompt,maxTokens:220});
    let parsed:{action:string;durationSeconds:number};
    let fallbackUsed=false;
    try{parsed=parseJSON(raw,actionSchema);}catch{parsed=fallbackActions[body.weakSphere];fallbackUsed=true;}
    fallbackUsed=fallbackUsed||mentalTask.test(parsed.action)||unsafeTask.test(parsed.action)||parsed.durationSeconds!==15;
    const action=fallbackUsed?fallbackActions[body.weakSphere]:parsed;
    const summaries:Partial<Record<SphereId,string>>={
      [body.strongSphere]:`Опора: «${body.strongSummary}»`,
      [body.weakSphere]:`Трение: «${body.frictionQuote}»`,
    };
    const persisted=await persistDeepAudit({userId:body.userId,summaries,result:{strengthSphere:body.strongSphere,weakSphere:body.weakSphere,...summaries,history:body.history,microAction:action}});
    return NextResponse.json({...action,fallbackUsed,persisted});
  }catch(error){
    return NextResponse.json(llmErrorBody(error,'Не удалось подготовить микро-действие.'),{status:error instanceof z.ZodError?400:502});
  }
}
