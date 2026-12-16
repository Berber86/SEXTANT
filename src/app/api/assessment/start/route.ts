import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildDilemmas, scoreAssessment, SPHERES, type AssessmentResponse, type SphereId } from '@/lib/assessment';
import { persistCompletedAssessment } from '@/lib/persist';

export const runtime = 'nodejs';
const scoreSchema = z.object(Object.fromEntries(SPHERES.map(s => [s.id, z.number().int().min(1).max(10)])));
const answerSchema = z.array(z.object({
  sphereId:z.enum(SPHERES.map(s=>s.id) as [SphereId,...SphereId[]]),
  dilemmaId:z.string().min(3),
  answerId:z.string().min(2),
  weight:z.number().min(-0.6).max(0.6),
})).length(8);

function ranked(scores:Record<SphereId,number>) {
  const sorted=SPHERES.map(s=>({id:s.id,score:scores[s.id]})).sort((a,b)=>a.score-b.score||SPHERES.findIndex(s=>s.id===a.id)-SPHERES.findIndex(s=>s.id===b.id));
  return {bottlenecks:sorted.slice(0,2).map(x=>x.id),strengths:sorted.slice(-2).map(x=>x.id)};
}

export async function POST(request: Request) {
  try {
    const body=await request.json();
    const scores=scoreSchema.parse(body.scores) as Record<SphereId,number>;
    const {strengths,bottlenecks}=ranked(scores);
    return NextResponse.json({strengths,bottlenecks,dilemmas:buildDilemmas(strengths,bottlenecks),total:8});
  } catch {
    return NextResponse.json({error:'Нужны оценки от 1 до 10 для всех 12 сфер.'},{status:400});
  }
}

export async function PUT(request: Request) {
  try {
    const body=await request.json();
    const scores=scoreSchema.parse(body.scores) as Record<SphereId,number>;
    const answers=answerSchema.parse(body.answers) as AssessmentResponse[];
    const {strengths,bottlenecks}=ranked(scores);
    const expectedDilemmas=buildDilemmas(strengths,bottlenecks);
    if(answers.length!==expectedDilemmas.length) return NextResponse.json({error:'Нужно ответить на все 8 дилемм.'},{status:400});
    const seen=new Set<string>();
    for(const answer of answers){
      const dilemma=expectedDilemmas.find(item=>item.id===answer.dilemmaId);
      const option=dilemma?.options.find(item=>item.id===answer.answerId);
      if(!dilemma||!option||dilemma.sphereId!==answer.sphereId||option.weight!==answer.weight||seen.has(answer.dilemmaId)){
        return NextResponse.json({error:'Ответы не соответствуют выбранным дилеммам.'},{status:400});
      }
      seen.add(answer.dilemmaId);
    }
    if(seen.size!==expectedDilemmas.length) return NextResponse.json({error:'Нужно ответить на все 8 дилемм.'},{status:400});
    const result=scoreAssessment(scores,answers);
    const persistence=await persistCompletedAssessment({scores,answers,result});
    return NextResponse.json({...result,...persistence});
  } catch {
    return NextResponse.json({error:'Не удалось проверить ответы. Проверьте, что пройдены все 8 дилемм.'},{status:400});
  }
}
