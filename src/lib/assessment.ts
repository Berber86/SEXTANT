import { getGenericCalibrationProfile, type CalibrationProfile } from '@/lib/calibration';
import { SPHERE_IDS, SPHERES_DATA, type SphereId } from '@/lib/spheres-data';
import { SPHERE_CALIBRATIONS, type SphereCalibrationRange } from '@/lib/sphere-calibration-data';
import { indicatorsFor, type Indicator, type Pole } from '@/lib/assessment-indicators';

const icons:Record<SphereId,string>={IMAGE_PRESENCE:'◉',HEALTH_PREVENTION:'✚',INCOME_FLOW:'↗',CAPITAL_SAVINGS:'◈',DIGITAL_FOCUS:'⌁',SPACE_ORDER:'⌂',PLAY_SPONTANEITY:'✳',CRAFT_MASTERY:'⚒',SOCIAL_STATUS:'★',COUPLE_INTIMACY:'♡',EROS_PASSION:'♧',STRESS_RESILIENCE:'◉',TRIBE_ALLIES:'⟡',SOLITUDE_DEPTH:'◌',PERSONAL_VECTOR:'✧',BOUNDARIES_NO:'⊣',DIALOGUE_HONESTY:'↔',AUDACITY_RISK:'↗',INTELLECTUAL_HUNGER:'⌘',SELF_COMPASSION:'♡',NUTRITION_RELATIONSHIP:'◇',VITAL_ENERGY:'☼',REST_DECOMPRESSION:'◷',SOCIAL_MAGNETISM:'◎'};
export const SPHERES=SPHERE_IDS.map(id=>({id,label:SPHERES_DATA[id].name,description:SPHERES_DATA[id].shortDesc,icon:icons[id]}));
export type { SphereId } from '@/lib/spheres-data';
export type AssessmentPrompt={id:string;sphereId:SphereId;polarity:Pole;prompt:string;indicators:Indicator[]};
export type AssessmentResponse={sphereId:SphereId;promptId:string;selectedIndicatorIds:string[]};
export type AssessmentResult={sphereId:SphereId;declared:number;score:number;confidence:number;friction:number;adjustment:number;insight:string;polarity:Pole;selectedIndicators:string[];indicatorCount:number;calibration:CalibrationProfile};
export type ScorePassOne={sphereId:SphereId;score:number;insight:string};
export type ScorePassTwo={sphereId:SphereId;friction:number};

function getCalibrationProfile(sphereId:SphereId,score:number):CalibrationProfile{
  const sphereProfiles=SPHERE_CALIBRATIONS[sphereId];
  if(!sphereProfiles)return getGenericCalibrationProfile(score);
  const points=Math.max(0,Math.min(100,score));
  const range:SphereCalibrationRange=points<=12?'0–12':points<=25?'13–25':points<=37?'26–37':points<=50?'38–50':points<=62?'51–62':points<=75?'63–75':points<=87?'76–87':'88–100';
  const profile=sphereProfiles.find(item=>item.range===range);
  if(!profile)return getGenericCalibrationProfile(points);
  return {band:profile.range,level:profile.title,title:profile.title,description:profile.description};
}

export function pickRandomSpheres(count=8,excludedSphereIds:SphereId[]=[]):SphereId[]{
  const excluded=new Set(excludedSphereIds);
  const shuffled=SPHERE_IDS.filter(id=>!excluded.has(id));
  for(let index=shuffled.length-1;index>0;index--){const target=Math.floor(Math.random()*(index+1));[shuffled[index],shuffled[target]]=[shuffled[target],shuffled[index]];}
  return shuffled.slice(0,Math.min(count,SPHERE_IDS.length));
}
export function rankPolarities(scores:Partial<Record<SphereId,number>>,selectedSphereIds:SphereId[]){
  const tieBreak=new Map(selectedSphereIds.map(id=>[id,Math.random()]));
  const ranked=[...selectedSphereIds].sort((a,b)=>((scores[b]??0)-(scores[a]??0))||(tieBreak.get(a)!-tieBreak.get(b)!));
  return {strengths:ranked.slice(0,2),bottlenecks:ranked.slice(-2).reverse()};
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
    const indicatorCount=selectedIndicators.length;
    const progress=indicatorCount/6;
    const midpoint=5.5;
    const centeringDelta=Math.sign(midpoint-declared)*Math.min(0.6,Math.abs(midpoint-declared));
    const poleDelta=polarity==='strength'?0.9:-0.9;
    const rawAdjustment=centeringDelta*(1-progress)+poleDelta*progress;
    const score=Math.max(1,Math.min(10,Math.round((declared+rawAdjustment)*10)/10));
    const adjustment=Math.round((score-declared)*10)/10;
    const confidence=Math.round(Math.max(0,1-Math.abs(adjustment)/4)*100);
    const friction=polarity==='bottleneck'?progress:1-progress;
    const direction=adjustment>0?'+':'';
    const insight=`Отмечено ${indicatorCount} из 6 признаков; оценка уточнена на ${direction}${adjustment.toFixed(1)} балла.`;
    return {sphereId,declared,score,confidence,friction,adjustment,insight,polarity,selectedIndicators,indicatorCount,calibration:getCalibrationProfile(sphereId,(score-1)/9*100)};
  });
  return {strengths,bottlenecks,selectedSphereIds,surfaceSphereIds:selectedSphereIds.filter(id=>!activeIds.includes(id)),declaredScores:scores,answers,results,overall:Math.round(results.reduce((sum,item)=>sum+item.score,0)/Math.max(results.length,1)*10)/10,completedAt:new Date().toISOString()};
}
