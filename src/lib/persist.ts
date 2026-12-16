import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { assessmentLogs, nodeStates, users } from '@/db/schema';
import { SPHERES, type AssessmentResponse, type SphereId } from '@/lib/assessment';

let client: ReturnType<typeof postgres> | null = null;
function getDb() {
  const url=process.env.DATABASE_URL;
  if(!url)return null;
  client ??=postgres(url,{max:1,idle_timeout:20,connect_timeout:10});
  return drizzle(client);
}

export async function persistCompletedAssessment(input: {
  scores: Partial<Record<SphereId,number>>;
  answers: AssessmentResponse[];
  result: {results:Array<{sphereId:SphereId;score:number;friction:number;confidence:number}>;strengths:SphereId[];bottlenecks:SphereId[];selectedSphereIds:SphereId[];surfaceSphereIds:SphereId[];overall:number;completedAt:string};
}): Promise<{persisted:boolean;userId?:string}> {
  const db=getDb();
  if(!db)return {persisted:false};
  try {
    let userId='';
    await db.transaction(async tx=>{
      const [user]=await tx.insert(users).values({}).returning({id:users.id});
      userId=user.id;
      const active=new Map(input.result.results.map(r=>[r.sphereId,r]));
      const selected=new Set(input.result.selectedSphereIds);
      await tx.insert(nodeStates).values(SPHERES.map(sphere=>{
        const item=active.get(sphere.id);
        const isSelected=selected.has(sphere.id);
        return {userId,sphereId:sphere.id,status:isSelected?'active' as const:'locked' as const,score:item?String(item.score):null,friction:item?String(item.friction):null,confidence:item?String(item.confidence):null,depthLevel:isSelected?1:0};
      }));
      await tx.insert(assessmentLogs).values({userId,stage:'cold_start_completed',declaredScores:input.scores,answers:input.answers,result:input.result});
    });
    return {persisted:true,userId};
  } catch {
    console.error('SEXTANT assessment persistence failed. Check DATABASE_URL and schema migration.');
    return {persisted:false};
  }
}

export async function persistDeepAudit(input: {
  userId?:string;
  summaries:Partial<Record<SphereId,string>>;
  result:Record<string,unknown>;
}):Promise<boolean>{
  const db=getDb();
  if(!db||!input.userId)return false;
  try{
    const entries=Object.entries(input.summaries) as [SphereId,string][];
    await db.transaction(async tx=>{
      for(const [sphereId,auditSummary] of entries){
        await tx.update(nodeStates).set({depthLevel:2,auditSummary,updatedAt:new Date()})
          .where(and(eq(nodeStates.userId,input.userId!),eq(nodeStates.sphereId,sphereId)));
      }
      await tx.insert(assessmentLogs).values({userId:input.userId!,stage:'deep_polarity_audit',declaredScores:{},answers:[],result:input.result});
    });
    return true;
  }catch{
    console.error('SEXTANT deep-audit persistence failed. Check DATABASE_URL and schema migration.');
    return false;
  }
}

export async function persistScoutCheckIn(input:{userId?:string;outcome:'done'|'skipped';note:string;action:string;durationSeconds:number}):Promise<boolean>{
  const db=getDb();
  if(!db||!input.userId)return false;
  try{
    await db.insert(assessmentLogs).values({userId:input.userId,stage:'scout_checkin',declaredScores:{},answers:[],result:{outcome:input.outcome,note:input.note,action:input.action,durationSeconds:input.durationSeconds,createdAt:new Date().toISOString()}});
    return true;
  }catch{
    console.error('SEXTANT scout check-in persistence failed. Check DATABASE_URL and schema migration.');
    return false;
  }
}
