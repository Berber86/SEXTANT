import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SPHERES, type SphereId } from '@/lib/assessment';
import { SPHERES_DATA } from '@/lib/spheres-data';

export const runtime='nodejs';
const sphereSchema=z.enum(SPHERES.map(item=>item.id) as [SphereId,...SphereId[]]);
const historySchema=z.array(z.object({question:z.string().max(240),answer:z.string().trim().min(1).max(800)})).length(3);
const requestSchema=z.object({sessionStep:z.literal('Step 4'),history:historySchema,strongSphere:sphereSchema,weakSphere:sphereSchema});

export async function POST(request:Request){
  try{
    const body=requestSchema.parse(await request.json());
    if(body.strongSphere===body.weakSphere||body.history[0].question!==SPHERES_DATA[body.strongSphere].auditQuestions.highKey||body.history[1].question!==SPHERES_DATA[body.weakSphere].auditQuestions.lowKey){
      return NextResponse.json({error:'Вопросы не совпадают с фиксированным порядком аудита.'},{status:400});
    }
    return NextResponse.json({
      sessionStep:body.sessionStep,
      strengthSphere:body.strongSphere,
      weakSphere:body.weakSphere,
      strengthSummary:body.history[0].answer.trim().slice(0,240),
      frictionQuote:body.history[1].answer.trim().slice(0,300),
      reflection:body.history[2].answer.trim().slice(0,300),
    });
  }catch{
    return NextResponse.json({error:'Шаг 4 требует трёх сохранённых ответов.'},{status:400});
  }
}
