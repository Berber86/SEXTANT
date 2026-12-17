import { SPHERE_IDS, SPHERES_DATA, type SphereId } from '@/lib/spheres-data';
import { indicatorsFor, type Indicator, type Pole } from '@/lib/assessment-indicators';

const icons:Record<SphereId,string>={IMAGE_PRESENCE:'◉',HEALTH_PREVENTION:'✚',INCOME_FLOW:'↗',CAPITAL_SAVINGS:'◈',DIGITAL_FOCUS:'⌁',SPACE_ORDER:'⌂',PLAY_SPONTANEITY:'✳',CRAFT_MASTERY:'⚒',SOCIAL_STATUS:'★',COUPLE_INTIMACY:'♡',EROS_PASSION:'♧',STRESS_RESILIENCE:'◉',TRIBE_ALLIES:'⟡',SOLITUDE_DEPTH:'◌',PERSONAL_VECTOR:'✧',BOUNDARIES_NO:'⊣',DIALOGUE_HONESTY:'↔',AUDACITY_RISK:'↗',INTELLECTUAL_HUNGER:'⌘',SELF_COMPASSION:'♡',NUTRITION_RELATIONSHIP:'◇',VITAL_ENERGY:'☼',REST_DECOMPRESSION:'◷',SOCIAL_MAGNETISM:'◎'};
export const SPHERES=SPHERE_IDS.map(id=>({id,label:SPHERES_DATA[id].name,description:SPHERES_DATA[id].shortDesc,icon:icons[id]}));
export type { SphereId } from '@/lib/spheres-data';
export type AssessmentPrompt={id:string;sphereId:SphereId;polarity:Pole;prompt:string;indicators:Indicator[]};
export type AssessmentResponse={sphereId:SphereId;promptId:string;selectedIndicatorIds:string[]};
export type AssessmentResult={sphereId:SphereId;declared:number;score:number;insight:string;polarity:Pole;selectedIndicators:string[];indicatorCount:number};

export function pickRandomSpheres(count=8,excludedSphereIds:SphereId[]=[]):SphereId[]{
  const excluded=new Set(excludedSphereIds);
  const shuffled=SPHERE_IDS.filter(id=>!excluded.has(id));
  for(let index=shuffled.length-1;index>0;index--){const target=Math.floor(Math.random()*(index+1));[shuffled[index],shuffled[target]]=[shuffled[target],shuffled[index]];}
  return shuffled.slice(0,Math.min(count,SPHERE_IDS.length));
}
export function rankPolarities(scores:Partial<Record<SphereId,number>>,selectedSphereIds:SphereId[]){
  const ranked=[...selectedSphereIds].sort((a,b)=>((scores[a]??0)-(scores[b]??0))||selectedSphereIds.indexOf(a)-selectedSphereIds.indexOf(b));
  return {strengths:ranked.slice(-2),bottlenecks:ranked.slice(0,2)};
}
export function buildAssessmentPrompts(strengths:SphereId[],bottlenecks:SphereId[]):AssessmentPrompt[]{
  return [
    ...strengths.map(sphereId=>({sphereId,polarity:'strength' as const})),
    ...bottlenecks.map(sphereId=>({sphereId,polarity:'bottleneck' as const})),
  ].map(({sphereId,polarity})=>({
    id:`${sphereId}:${polarity}`,
    sphereId,
    polarity,
    prompt:polarity==='strength'?'Какие признаки сильного полюса часто описывают твой опыт?':'Какие признаки напряжения в этой сфере часто описывают твой опыт?',
    indicators:indicatorsFor(sphereId,polarity),
  }));
}

export function scoreAssessment(scores:Partial<Record<SphereId,number>>,answers:AssessmentResponse[],selectedSphereIds:SphereId[],strengths:SphereId[],bottlenecks:SphereId[]){
  const activeIds=[...strengths,...bottlenecks];
  const results=activeIds.map(sphereId=>{
    const declared=scores[sphereId]!;
    const polarity: Pole=strengths.includes(sphereId)?'strength':'bottleneck';
    const answer=answers.find(item=>item.sphereId===sphereId);
    const selectedIndicators=answer?.selectedIndicatorIds.map(id=>indicatorsFor(sphereId,polarity).find(item=>item.id===id)!.text)??[];
    return {
      sphereId,
      declared,
      score:declared,
      insight:'Исходная самооценка сохранена без изменений; отмеченные признаки — только контекст.',
      polarity,
      selectedIndicators,
      indicatorCount:selectedIndicators.length,
    };
  });
  return {strengths,bottlenecks,selectedSphereIds,surfaceSphereIds:selectedSphereIds.filter(id=>!activeIds.includes(id)),declaredScores:scores,answers,results,overall:Math.round(results.reduce((sum,item)=>sum+item.score,0)/Math.max(results.length,1)*10)/10,completedAt:new Date().toISOString()};
}
