import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildAssessmentPrompts, rankPolarities, scoreAssessment, SPHERES, type AssessmentResponse, type SphereId } from '@/lib/assessment';
import { persistCompletedAssessment } from '@/lib/persist';

export const runtime='nodejs';
const sphereEnum=z.enum(SPHERES.map(s=>s.id) as [SphereId,...SphereId[]]);
const scoreSchema=z.partialRecord(sphereEnum,z.number().int().min(1).max(10)).refine(scores=>Object.keys(scores).length===8,'Нужно оценить ровно восемь сфер.');
const selectedSchema=z.array(sphereEnum).length(8).refine(items=>new Set(items).size===8,'Сферы должны быть уникальными.');
const polaritySchema=z.array(sphereEnum).length(2).refine(items=>new Set(items).size===2,'Полярности должны быть уникальными.');
const answerSchema=z.array(z.object({
  sphereId:sphereEnum,
  promptId:z.string().min(3).max(100),
  selectedIndicatorIds:z.array(z.string().min(1).max(120)).max(6),
})).length(4);

export async function POST(request:Request){
  try{
    const body=await request.json();
    const scores=scoreSchema.parse(body.scores) as Partial<Record<SphereId,number>>;
    const selectedSphereIds=Object.keys(scores) as SphereId[];
    const {strengths,bottlenecks}=rankPolarities(scores,selectedSphereIds);
    return NextResponse.json({selectedSphereIds,strengths,bottlenecks,prompts:buildAssessmentPrompts(strengths,bottlenecks),total:4});
  }catch{
    return NextResponse.json({error:'Нужны оценки от 1 до 10 ровно для восьми выбранных сфер.'},{status:400});
  }
}

export async function PUT(request:Request){
  try{
    const body=await request.json();
    const scores=scoreSchema.parse(body.scores) as Partial<Record<SphereId,number>>;
    const selectedSphereIds=selectedSchema.parse(body.selectedSphereIds) as SphereId[];
    const strengths=polaritySchema.parse(body.strengths) as SphereId[];
    const bottlenecks=polaritySchema.parse(body.bottlenecks) as SphereId[];
    const scoreIds=Object.keys(scores);
    if(scoreIds.length!==selectedSphereIds.length||!selectedSphereIds.every(id=>scoreIds.includes(id)))return NextResponse.json({error:'Оценки не совпадают с выбранными сферами.'},{status:400});
    if(strengths.some(id=>bottlenecks.includes(id))||[...strengths,...bottlenecks].some(id=>!selectedSphereIds.includes(id)))return NextResponse.json({error:'Полярности не соответствуют выбранным сферам.'},{status:400});
    const answers=answerSchema.parse(body.answers) as AssessmentResponse[];
    const expectedPrompts=buildAssessmentPrompts(strengths,bottlenecks);
    if(answers.length!==expectedPrompts.length)return NextResponse.json({error:'Нужно проверить все четыре выбранные сферы.'},{status:400});
    const seen=new Set<string>();
    for(const answer of answers){
      const prompt=expectedPrompts.find(item=>item.id===answer.promptId);
      if(!prompt||prompt.sphereId!==answer.sphereId||seen.has(answer.promptId)||new Set(answer.selectedIndicatorIds).size!==answer.selectedIndicatorIds.length||answer.selectedIndicatorIds.some(id=>!prompt.indicators.some(indicator=>indicator.id===id))){
        return NextResponse.json({error:'Отметки не соответствуют признакам выбранных сфер.'},{status:400});
      }
      seen.add(answer.promptId);
    }
    if(seen.size!==expectedPrompts.length)return NextResponse.json({error:'Нужно проверить все четыре выбранные сферы.'},{status:400});
    const result=scoreAssessment(scores,answers,selectedSphereIds,strengths,bottlenecks);
    const persistence=await persistCompletedAssessment({scores,answers,result});
    return NextResponse.json({...result,...persistence});
  }catch(error){
    const message=error instanceof z.ZodError?'Проверьте оценки восьми сфер и отметки четырёх полюсов.':'Не удалось проверить ответы. Повторите калибровку.';
    return NextResponse.json({error:message},{status:400});
  }
}
