import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildDilemmas, rankPolarities, scoreAssessment, SPHERES, type AssessmentResponse, type SphereId } from '@/lib/assessment';
import { persistCompletedAssessment } from '@/lib/persist';

export const runtime='nodejs';
const sphereEnum=z.enum(SPHERES.map(s=>s.id) as [SphereId,...SphereId[]]);
const scoreSchema=z.partialRecord(sphereEnum,z.number().int().min(1).max(10)).refine(scores=>Object.keys(scores).length===8,'Нужно оценить ровно восемь сфер.');
const selectedSchema=z.array(sphereEnum).length(8).refine(items=>new Set(items).size===8,'Сферы должны быть уникальными.');
const polaritySchema=z.array(sphereEnum).length(2).refine(items=>new Set(items).size===2,'Полярности должны быть уникальными.');
const answerSchema=z.array(z.object({
  sphereId:sphereEnum,
  dilemmaId:z.string().min(3),
  answerId:z.enum(['A','B']),
  weight:z.number().min(-0.6).max(0.6),
})).length(8);

function getPolarity(scores:Partial<Record<SphereId,number>>,selected:SphereId[]){return rankPolarities(scores,selected);}
function validPolarities(selected:SphereId[],strengths:SphereId[],bottlenecks:SphereId[]){
  return strengths.every(id=>selected.includes(id))&&bottlenecks.every(id=>selected.includes(id))&&strengths.every(id=>!bottlenecks.includes(id));
}

export async function POST(request:Request){
  try{
    const body=await request.json();
    const scores=scoreSchema.parse(body.scores) as Partial<Record<SphereId,number>>;
    const selectedSphereIds=Object.keys(scores) as SphereId[];
    const {strengths,bottlenecks}=getPolarity(scores,selectedSphereIds);
    return NextResponse.json({selectedSphereIds,strengths,bottlenecks,dilemmas:buildDilemmas(strengths,bottlenecks),total:8});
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
    if(!validPolarities(selectedSphereIds,strengths,bottlenecks))return NextResponse.json({error:'Полярности не соответствуют выбранным сферам.'},{status:400});
    const answers=answerSchema.parse(body.answers) as AssessmentResponse[];
    const expectedDilemmas=buildDilemmas(strengths,bottlenecks);
    if(answers.length!==expectedDilemmas.length)return NextResponse.json({error:'Нужно ответить на все 8 дилемм.'},{status:400});
    const seen=new Set<string>();
    for(const answer of answers){
      const dilemma=expectedDilemmas.find(item=>item.id===answer.dilemmaId);
      const option=dilemma?.options.find(item=>item.id===answer.answerId);
      if(!dilemma||!option||dilemma.sphereId!==answer.sphereId||option.weight!==answer.weight||seen.has(answer.dilemmaId)){
        return NextResponse.json({error:'Ответы не соответствуют выбранным дилеммам.'},{status:400});
      }
      seen.add(answer.dilemmaId);
    }
    if(seen.size!==expectedDilemmas.length)return NextResponse.json({error:'Нужно ответить на все 8 дилемм.'},{status:400});
    const result=scoreAssessment(scores,answers,selectedSphereIds,strengths,bottlenecks);
    const persistence=await persistCompletedAssessment({scores,answers,result});
    return NextResponse.json({...result,...persistence});
  }catch(error){
    const message=error instanceof z.ZodError?'Проверьте оценки восьми сфер и все ответы.':'Не удалось проверить ответы. Проверьте, что пройдены все 8 дилемм.';
    return NextResponse.json({error:message},{status:400});
  }
}
