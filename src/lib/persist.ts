import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { assessmentLogs, nodeStates, users } from '@/db/schema';
import { SPHERES, type AssessmentResponse, type SphereId } from '@/lib/assessment';

let client: ReturnType<typeof postgres> | null = null;

export async function persistCompletedAssessment(input: {
  scores: Record<SphereId, number>;
  answers: AssessmentResponse[];
  result: { results: Array<{sphereId:SphereId;score:number;friction:number;confidence:number}>; strengths:SphereId[]; bottlenecks:SphereId[]; overall:number; completedAt:string };
}): Promise<boolean> {
  const url = process.env.DATABASE_URL;
  if (!url) return false;
  try {
    client ??= postgres(url, { max: 1, idle_timeout: 20, connect_timeout: 10 });
    const db = drizzle(client);
    await db.transaction(async tx => {
      const [user] = await tx.insert(users).values({}).returning({id:users.id});
      const active = new Map(input.result.results.map(r=>[r.sphereId,r]));
      await tx.insert(nodeStates).values(SPHERES.map(sphere=>{
        const item=active.get(sphere.id);
        return {userId:user.id,sphereId:sphere.id,status:item?'active' as const:'locked' as const,score:item?String(item.score):null,friction:item?String(item.friction):null,confidence:item?String(item.confidence):null};
      }));
      await tx.insert(assessmentLogs).values({
        userId:user.id,
        stage:'completed',
        declaredScores:input.scores,
        answers:input.answers,
        result:input.result,
      });
    });
    return true;
  } catch (error) {
    console.error('SEXTANT assessment persistence failed:', error instanceof Error ? error.message : 'unknown database error');
    return false;
  }
}
