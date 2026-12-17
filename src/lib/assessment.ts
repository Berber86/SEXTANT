import { getGenericCalibrationProfile, type CalibrationProfile } from '@/lib/calibration';
import { SPHERE_IDS, SPHERES_DATA, type SphereId } from '@/lib/spheres-data';
import { SPHERE_CALIBRATIONS, type SphereCalibrationRange } from '@/lib/sphere-calibration-data';

const icons:Record<SphereId,string>={IMAGE_PRESENCE:'◉',HEALTH_PREVENTION:'✚',INCOME_FLOW:'↗',CAPITAL_SAVINGS:'◈',DIGITAL_FOCUS:'⌁',SPACE_ORDER:'⌂',PLAY_SPONTANEITY:'✳',CRAFT_MASTERY:'⚒',SOCIAL_STATUS:'★',COUPLE_INTIMACY:'♡',EROS_PASSION:'♧',STRESS_RESILIENCE:'◉',TRIBE_ALLIES:'⟡',SOLITUDE_DEPTH:'◌',PERSONAL_VECTOR:'✧',BOUNDARIES_NO:'⊣',DIALOGUE_HONESTY:'↔',AUDACITY_RISK:'↗',INTELLECTUAL_HUNGER:'⌘',SELF_COMPASSION:'♡',NUTRITION_RELATIONSHIP:'◇',VITAL_ENERGY:'☼',REST_DECOMPRESSION:'◷',SOCIAL_MAGNETISM:'◎'};
export const SPHERES=SPHERE_IDS.map(id=>({id,label:SPHERES_DATA[id].name,description:SPHERES_DATA[id].shortDesc,icon:icons[id]}));
export type { SphereId } from '@/lib/spheres-data';
export type QuestionOption={id:'A'|'B';label:string;weight:0.6|-0.6};
export type Dilemma={id:string;sphereId:SphereId;polarity:'strength'|'bottleneck';prompt:string;options:[QuestionOption,QuestionOption]};
export type AssessmentResponse={sphereId:SphereId;dilemmaId:string;answerId:'A'|'B';weight:0.6|-0.6};
export type AssessmentResult={sphereId:SphereId;declared:number;score:number;confidence:number;friction:number;adjustment:number;insight:string;polarity:'strength'|'bottleneck';calibration:CalibrationProfile};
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
export function buildDilemmas(strengths:SphereId[],bottlenecks:SphereId[]):Dilemma[]{
  return [...strengths.map(id=>({id,polarity:'strength' as const})),...bottlenecks.map(id=>({id,polarity:'bottleneck' as const}))]
    .flatMap(({id:sphereId,polarity})=>SPHERES_DATA[sphereId].dilemmas.map(dilemma=>({id:dilemma.id,sphereId,polarity,prompt:'Какой вариант точнее описывает твой обычный выбор?',options:[{id:'A' as const,label:dilemma.textA,weight:0.6 as const},{id:'B' as const,label:dilemma.textB,weight:-0.6 as const}]})));
}
export function scoreAssessment(scores:Partial<Record<SphereId,number>>,answers:AssessmentResponse[],selectedSphereIds:SphereId[],strengths:SphereId[],bottlenecks:SphereId[]){
  const activeIds=[...strengths,...bottlenecks];
  const results=activeIds.map(sphereId=>{
    const declared=scores[sphereId]!;
    const sphereAnswers=answers.filter(answer=>answer.sphereId===sphereId);
    const meanWeight=sphereAnswers.reduce((sum,answer)=>sum+answer.weight,0)/Math.max(sphereAnswers.length,1);
    const score=Math.max(1,Math.min(10,Math.round((declared+meanWeight*1.5)*10)/10));
    const adjustment=Math.round((score-declared)*10)/10;
    const confidence=Math.round(Math.max(0,1-Math.abs(adjustment)/4)*100);
    const friction=Math.round(Math.max(0,Math.min(1,(1-meanWeight)/2))*100)/100;
    return {sphereId,declared,score,confidence,friction,adjustment,insight:adjustment>0.2?'Выборы в ситуациях оказались устойчивее заявленной оценки.':adjustment< -0.2?'В ситуациях проявилось больше трения, чем отражает заявленная оценка.':'Ответы в ситуациях в целом совпали с заявленной оценкой.',polarity:strengths.includes(sphereId)?'strength' as const:'bottleneck' as const,calibration:getCalibrationProfile(sphereId,(score-1)/9*100)};
  });
  return {strengths,bottlenecks,selectedSphereIds,surfaceSphereIds:selectedSphereIds.filter(id=>!activeIds.includes(id)),declaredScores:scores,answers,results,overall:Math.round(results.reduce((sum,item)=>sum+item.score,0)/Math.max(results.length,1)*10)/10,completedAt:new Date().toISOString()};
}
