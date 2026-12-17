'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, Check, Clock3, LoaderCircle, RefreshCw, ShieldCheck, Sparkles, Waves, X } from 'lucide-react';
import { SPHERES, type SphereId } from '@/lib/assessment';
import type { LLMClientSettings } from '@/lib/llm-client';

type Horizon='daily'|'weekly'|'monthly';
type Quest={id:string;sphereId:SphereId;horizon:Horizon;title:string;action:string;alternativeAction:string;minutes:number;supportSphereIds:SphereId[];supportMechanism:string;expectedOutcome:string;checkpoints:string[];optionalExtension:string|null;extensionNeedsSpending:boolean;extensionCost:string|null;extensionNeedsContact:boolean;extensionDependency:string|null;extensionRisk:string|null};
type QuestCheckin={id:string;questId:string;outcome:'done'|'skipped';difficulty:number;note:string;createdAt:string};
type QuestProgram={version:2;assessmentId:string;createdAt:string;batchScores:Partial<Record<SphereId,number>>;batchStrengthIds:SphereId[];focusSphereIds:SphereId[];supportSphereIds:SphereId[];supportEvidenceBySphere:Partial<Record<SphereId,string>>;quests:Quest[];checkins:QuestCheckin[];adaptedCheckinIds:string[]};
type AssessmentBatch={id:string;completedAt:string;scores:Partial<Record<SphereId,number>>;strengths:SphereId[];bottlenecks:SphereId[];supportEvidence?:Partial<Record<SphereId,string>>;selectedIndicatorsBySphere?:Partial<Record<SphereId,string[]>>};
type CheckinDraft={quest:Quest;outcome:'done'|'skipped'};
const sphereById=Object.fromEntries(SPHERES.map(sphere=>[sphere.id,sphere])) as Record<SphereId,(typeof SPHERES)[number]>;
const sphereIdSet=new Set<string>(SPHERES.map(sphere=>sphere.id));
const QUEST_ARCHIVE_KEY='sextant.quests.archive.v2';
const ASSESSMENT_BATCHES_KEY='sextant.assessment-batches.v1';
function normalizeQuest(quest:Quest):Quest{return {...quest,expectedOutcome:typeof quest.expectedOutcome==='string'?quest.expectedOutcome:'Попробовать действие и отметить, что удалось наблюдать.',checkpoints:Array.isArray(quest.checkpoints)?quest.checkpoints:[quest.action],optionalExtension:typeof quest.optionalExtension==='string'?quest.optionalExtension:null,extensionNeedsSpending:Boolean(quest.extensionNeedsSpending),extensionCost:typeof quest.extensionCost==='string'?quest.extensionCost:quest.optionalExtension?(quest.extensionNeedsSpending?'Возможны расходы; сумма не указана.':'Дополнительные расходы не указаны в старом плане.') :null,extensionNeedsContact:Boolean(quest.extensionNeedsContact),extensionDependency:typeof quest.extensionDependency==='string'?quest.extensionDependency:quest.optionalExtension?(quest.extensionNeedsContact?'Возможно участие другого человека; детали не указаны.':'Не указано в старом плане.') :null,extensionRisk:typeof quest.extensionRisk==='string'?quest.extensionRisk:quest.optionalExtension?'Не оценён в старом плане.':null};}
function normalizeProgram(program:QuestProgram):QuestProgram{return {...program,supportEvidenceBySphere:program.supportEvidenceBySphere??{},quests:(program.quests??[]).map(normalizeQuest)};}
const visibleHorizons=['daily','weekly'] as const;
const horizonDetails:Record<(typeof visibleHorizons)[number],{label:string;eyebrow:string;description:string}>={
  daily:{label:'Сегодня',eyebrow:'ДНЕВНЫЙ КВЕСТ',description:'Один небольшой шаг в выбранном фокусе.'},
  weekly:{label:'На этой неделе',eyebrow:'НЕДЕЛЬНЫЙ КВЕСТ',description:'Самостоятельная практика или небольшой результат.'},
};

export function QuestPlanner({assessmentId,scores,selectedIndicatorsBySphere,strengths,supportEvidence,hasCurrentBatch,settings,onBack,onOpenSettings,onArchiveUpdated}:{assessmentId:string;scores:Partial<Record<SphereId,number>>;selectedIndicatorsBySphere:Partial<Record<SphereId,string[]>>;strengths:SphereId[];supportEvidence:Partial<Record<SphereId,string>>;hasCurrentBatch:boolean;settings:LLMClientSettings;onBack:()=>void;onOpenSettings:()=>void;onArchiveUpdated:()=>void}){
  const [programs,setPrograms]=useState<QuestProgram[]>([]);
  const [assessmentBatches,setAssessmentBatches]=useState<AssessmentBatch[]>([]);
  const [activeAssessmentId,setActiveAssessmentId]=useState(assessmentId);
  const [restored,setRestored]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [checkin,setCheckin]=useState<CheckinDraft|null>(null);
  const [difficulty,setDifficulty]=useState(3);
  const [note,setNote]=useState('');
  const [pendingAdjustment,setPendingAdjustment]=useState<string|null>(null);
  const [targetContext,setTargetContext]=useState<Partial<Record<SphereId,string>>>({});
  const activeProgram=programs.find(item=>item.assessmentId===activeAssessmentId)??null;
  const currentBatchScores=useMemo(()=>Object.fromEntries(Object.entries(scores).filter((entry):entry is [string,number]=>typeof entry[1]==='number')) as Partial<Record<SphereId,number>>,[scores]);
  const currentBatch=hasCurrentBatch&&assessmentId?{id:assessmentId,completedAt:assessmentId,scores:currentBatchScores,strengths,bottlenecks:[] as SphereId[],supportEvidence,selectedIndicatorsBySphere}:undefined;
  const activeBatch=assessmentBatches.find(batch=>batch.id===activeAssessmentId)??(activeAssessmentId===assessmentId?currentBatch:undefined);
  const activeScores=activeBatch?.scores??{};
  const activeScoreCount=Object.keys(activeScores).length;
  const activeTargetIds=Object.entries(activeScores).filter((entry):entry is [string,number]=>typeof entry[1]==='number').sort((a,b)=>a[1]-b[1]).slice(0,2).map(([id])=>id as SphereId);
  const activeStrengthIds=Object.entries(activeScores).filter((entry):entry is [string,number]=>typeof entry[1]==='number').sort((a,b)=>b[1]-a[1]).slice(0,2).map(([id])=>id as SphereId);
  const activeFocusNames=activeProgram?.focusSphereIds.map(id=>sphereById[id].label)??[];
  const completedCount=activeProgram?.checkins.filter(item=>item.outcome==='done'&&activeProgram.quests.some(quest=>quest.id===item.questId&&(quest.horizon==='daily'||quest.horizon==='weekly'))).length??0;
  const historySupports=useMemo(()=>{
    const items=assessmentBatches.filter(batch=>batch.id!==activeAssessmentId).flatMap(batch=>Object.entries(batch.scores).filter((entry):entry is [string,number]=>typeof entry[1]==='number').sort((a,b)=>b[1]-a[1]).slice(0,2).flatMap(([id,score])=>{
      const sphereId=id as SphereId;return [{sphereId,score,evidence:batch.supportEvidence?.[sphereId],indicators:batch.selectedIndicatorsBySphere?.[sphereId]??[]}];
    }));
    const unique=new Map<SphereId,{sphereId:SphereId;score:number;evidence?:string;indicators:string[]}>();
    for(const item of items){const existing=unique.get(item.sphereId);if(!existing||item.score>existing.score)unique.set(item.sphereId,item);}
    return [...unique.values()];
  },[assessmentBatches,activeAssessmentId]);

  useEffect(()=>{
    try{
      const rawHistory=JSON.parse(localStorage.getItem(ASSESSMENT_BATCHES_KEY)??'[]') as AssessmentBatch[];
      const batches=Array.isArray(rawHistory)?rawHistory.filter(batch=>batch&&typeof batch.id==='string'&&batch.scores&&Array.isArray(batch.strengths)):[];
      if(hasCurrentBatch&&assessmentId){
        const currentIndex=batches.findIndex(batch=>batch.id===assessmentId);
        const prior=currentIndex>=0?batches[currentIndex]:undefined;
        const currentRanked=Object.entries(currentBatchScores).filter((entry):entry is [string,number]=>typeof entry[1]==='number').sort((a,b)=>a[1]-b[1]);
        const currentStrengths=currentRanked.slice(-2).reverse().map(([id])=>id as SphereId);
        const currentBottlenecks=currentRanked.slice(0,2).map(([id])=>id as SphereId);
        const current:AssessmentBatch={id:assessmentId,completedAt:assessmentId,scores:currentBatchScores,strengths:currentStrengths,bottlenecks:currentBottlenecks,supportEvidence:Object.keys(supportEvidence).length?supportEvidence:prior?.supportEvidence,selectedIndicatorsBySphere:Object.keys(selectedIndicatorsBySphere).length?selectedIndicatorsBySphere:prior?.selectedIndicatorsBySphere};
        if(currentIndex>=0)batches[currentIndex]=current;else batches.push(current);
        localStorage.setItem(ASSESSMENT_BATCHES_KEY,JSON.stringify(batches));
      }
      setAssessmentBatches(batches);

      const rawArchive=JSON.parse(localStorage.getItem(QUEST_ARCHIVE_KEY)??'{"version":2,"programs":[]}') as {version?:number;programs?:QuestProgram[]};
      const archive=rawArchive.version===2&&Array.isArray(rawArchive.programs)?rawArchive.programs.map(normalizeProgram):[];
      const migrated=[...archive];
      for(let index=0;index<localStorage.length;index++){
        const key=localStorage.key(index);if(!key?.startsWith('sextant.quests.v1.'))continue;
        try{
          const legacy=JSON.parse(localStorage.getItem(key)??'null') as Record<string,unknown>|null;
          if(!legacy||legacy.version!==1||typeof legacy.assessmentId!=='string'||!Array.isArray(legacy.quests))continue;
          const batch=batches.find(item=>item.id===legacy.assessmentId);
          if(migrated.some(item=>item.assessmentId===legacy.assessmentId))continue;
          migrated.push({version:2,assessmentId:legacy.assessmentId,createdAt:typeof legacy.createdAt==='string'?legacy.createdAt:new Date().toISOString(),batchScores:batch?.scores??{},batchStrengthIds:batch?.strengths??[],focusSphereIds:Array.isArray(legacy.focusSphereIds)?legacy.focusSphereIds as SphereId[]:[],supportSphereIds:Array.isArray(legacy.supportSphereIds)?legacy.supportSphereIds as SphereId[]:[],supportEvidenceBySphere:batch?.supportEvidence??{},quests:(legacy.quests as Quest[]).map(normalizeQuest),checkins:Array.isArray(legacy.checkins)?legacy.checkins as QuestCheckin[]:[],adaptedCheckinIds:Array.isArray(legacy.adaptedCheckinIds)?legacy.adaptedCheckinIds as string[]:[]});
        }catch{}
      }
      setPrograms(migrated);
      const latestBatch=[...batches].sort((a,b)=>Date.parse(a.completedAt)-Date.parse(b.completedAt)).at(-1);
      setActiveAssessmentId(hasCurrentBatch&&assessmentId?assessmentId:(latestBatch?.id??migrated.at(-1)?.assessmentId??''));
      if(migrated.length>0)localStorage.setItem(QUEST_ARCHIVE_KEY,JSON.stringify({version:2,programs:migrated}));
    }catch{}
    setRestored(true);
  },[assessmentId,currentBatchScores,selectedIndicatorsBySphere,strengths,supportEvidence,hasCurrentBatch]);
  useEffect(()=>{
    if(!restored)return;
    try{localStorage.setItem(QUEST_ARCHIVE_KEY,JSON.stringify({version:2,programs}));}catch{}
  },[programs,restored]);

  async function generatePlan(){
    if(!activeBatch){setError('Для создания плана выберите сохранённую партию оценок.');return;}
    if(activeScoreCount<4){setError('Для приоритетов нужны оценки минимум четырёх разных сфер в этой партии.');return;}
    if(activeProgram&&!window.confirm('Пересоздать квесты этой партии? Сохранённые в текущем плане чек-ины будут заменены.'))return;
    const selected=Object.entries(activeScores).map(([sphereId,score])=>({sphereId,score}));
    const currentStrengthIds=activeStrengthIds.filter(id=>typeof activeScores[id]==='number').slice(0,2);
    if(currentStrengthIds.length<2){setError('В этой партии не найдены две сильные сферы-опоры.');return;}
    setBusy(true);setError('');
    try{
      const currentSupportEvidence=currentStrengthIds.flatMap(id=>typeof activeBatch.supportEvidence?.[id]==='string'&&activeBatch.supportEvidence[id]!.trim()?[{sphereId:id,evidence:activeBatch.supportEvidence[id]!}]:[]);
      const contexts=activeTargetIds.flatMap(sphereId=>targetContext[sphereId]?.trim()?[{sphereId,context:targetContext[sphereId]!.trim()}]:[]);
      const indicatorContextIds=new Set([...activeTargetIds,...currentStrengthIds,...historySupports.map(item=>item.sphereId)]);
      const indicatorContext=[...indicatorContextIds].flatMap(sphereId=>{
        const indicators=activeBatch.selectedIndicatorsBySphere?.[sphereId]?.length?activeBatch.selectedIndicatorsBySphere[sphereId]:historySupports.find(item=>item.sphereId===sphereId)?.indicators??[];
        return indicators.length?[{sphereId,indicators}]:[];
      });
      const response=await fetch('/api/quests/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:settings.provider,model:settings.model,apiKey:settings.keys[settings.provider],scores:selected,currentStrengthIds,currentSupportEvidence,targetContext:contexts,indicatorContext,supportCandidates:historySupports.map(({sphereId,score,evidence})=>({sphereId,score,evidence}))})});
      const raw=await response.text();let data:Record<string,unknown>={};try{data=JSON.parse(raw) as Record<string,unknown>;}catch{}
      if(!response.ok){const diagnostics=Array.isArray(data.diagnostics)?data.diagnostics.filter((item):item is string=>typeof item==='string'):[];throw new Error([typeof data.error==='string'?data.error:`Не удалось создать план (HTTP ${response.status}).`,...diagnostics].join('\n'));}
      const quests=(data.quests as Omit<Quest,'id'>[]).map(quest=>({...quest,id:`${quest.sphereId}-${quest.horizon}`}));
      const evidenceBySphere=new Map<SphereId,string>([...historySupports.flatMap(item=>item.evidence?[[item.sphereId,item.evidence] as [SphereId,string]]:[]),...currentSupportEvidence.map(item=>[item.sphereId,item.evidence] as [SphereId,string])]);
      const selectedSupportIds=data.supportSphereIds as SphereId[];
      const supportEvidenceBySphere=Object.fromEntries(selectedSupportIds.flatMap(id=>evidenceBySphere.has(id)?[[id,evidenceBySphere.get(id)!]]:[])) as Partial<Record<SphereId,string>>;
      const next:QuestProgram={version:2,assessmentId:activeAssessmentId,createdAt:typeof data.createdAt==='string'?data.createdAt:new Date().toISOString(),batchScores:activeBatch.scores,batchStrengthIds:currentStrengthIds,focusSphereIds:data.focusSphereIds as SphereId[],supportSphereIds:selectedSupportIds,supportEvidenceBySphere,quests,checkins:[],adaptedCheckinIds:[]};
      setPrograms(previous=>[...previous.filter(item=>item.assessmentId!==activeAssessmentId),next]);
      onArchiveUpdated();
    }catch(caught){setError(caught instanceof Error?caught.message:'Не удалось создать план. Проверьте настройки модели и повторите попытку.');}
    finally{setBusy(false);}
  }
  function saveCheckin(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!checkin||!activeProgram)return;
    const item:QuestCheckin={id:crypto.randomUUID(),questId:checkin.quest.id,outcome:checkin.outcome,difficulty,note:note.trim(),createdAt:new Date().toISOString()};
    setPrograms(previous=>previous.map(program=>program.assessmentId===activeAssessmentId?{...program,checkins:[...program.checkins,item]}:program));
    setPendingAdjustment((item.outcome==='skipped'||item.difficulty>=4)&&checkin.quest.action!==checkin.quest.alternativeAction?item.id:null);
    setCheckin(null);setNote('');setDifficulty(3);
  }
  function acceptAdjustment(item:QuestCheckin){
    if(!activeProgram)return;
    const quest=activeProgram.quests.find(candidate=>candidate.id===item.questId);if(!quest)return;
    setPrograms(previous=>previous.map(program=>program.assessmentId===activeAssessmentId?{...program,quests:program.quests.map(candidate=>candidate.id===quest.id?{...candidate,action:candidate.alternativeAction,minutes:Math.max(2,Math.round(candidate.minutes*.65))}:candidate),adaptedCheckinIds:[...program.adaptedCheckinIds,item.id]}:program));
    setPendingAdjustment(null);
  }
  const latestCheckin=(questId:string)=>activeProgram?.checkins.filter(item=>item.questId===questId).at(-1);
  const performed=(questId:string)=>activeProgram?.checkins.filter(item=>item.questId===questId&&item.outcome==='done').length??0;
  const selectBatch=(id:string)=>{setActiveAssessmentId(id);setTargetContext({});setPendingAdjustment(null);setCheckin(null);setError('');};
  const batchLabel=(id:string)=>{
    const batch=assessmentBatches.find(item=>item.id===id);
    const date=Date.parse(batch?.completedAt??id);
    const count=Object.keys(batch?.scores??(id===assessmentId?currentBatchScores:{})).length;
    return `${Number.isFinite(date)?new Date(date).toLocaleDateString('ru-RU'):'Партия'} · ${count} сфер`;
  };

  return <section className="quest-page">
    <div className="quest-page-top"><button type="button" className="text-button" onClick={onBack}><ArrowLeft size={15}/> К результатам</button><span className="quest-save-label"><ShieldCheck size={13}/> Партии и отметки сохраняются в этом браузере</span></div>
    <header className="quest-hero"><div className="quest-hero-mark"><Waves size={20}/></div><div><div className="section-kicker">КАРТА ДЕЙСТВИЙ · ПЛАНЫ ПО ПАРТИЯМ</div><h1>Квесты для <em>роста.</em></h1><p>Каждая новая партия получает собственный план. Сильные сферы из прошлых партий могут поддержать новый фокус; старые квесты и чек-ины остаются доступны параллельно.</p></div></header>
    <div className="quest-batch-switcher"><div><div className="section-kicker">ПАРТИИ ОЦЕНОК И ПЛАНЫ</div><p>Выберите партию, чтобы открыть её квесты. План для новой партии создаётся отдельно и не перенастраивает прежние.</p></div><div className="quest-batch-tabs" aria-label="Партии квестов">
      {[...new Set([...assessmentBatches.map(item=>item.id),...programs.map(item=>item.assessmentId),...(hasCurrentBatch&&assessmentId?[assessmentId]:[])])].map((id,index)=><button type="button" aria-pressed={activeAssessmentId===id} className={activeAssessmentId===id?'quest-batch-tab quest-batch-tab-active':'quest-batch-tab'} key={id} onClick={()=>selectBatch(id)}><span>ПАРТИЯ {String(index+1).padStart(2,'0')}</span><strong>{batchLabel(id)}</strong>{programs.some(item=>item.assessmentId===id)&&<small>ПЛАН СОХРАНЁН</small>}</button>)}
    </div></div>
    {!activeProgram&&activeBatch&&<div className="quest-empty"><div className="quest-empty-icon"><Sparkles size={20}/></div><div className="section-kicker">ПАРТИЯ · {activeScoreCount} ОЦЕНОК</div><h2>Собрать план для этой партии?</h2><p>Две сферы с наименьшими оценками этой партии станут фокусом. Сильные опоры система выберет из сильных сфер всех остальных партий. Для каждой целевой сферы появятся самостоятельные дневной и недельный квесты.</p><div className="quest-context-fields">{activeTargetIds.map(id=><label key={id}><span>Что сейчас труднее всего в сфере «{sphereById[id].label}»? · необязательно</span><textarea maxLength={240} value={targetContext[id]??''} onChange={event=>setTargetContext(previous=>({...previous,[id]:event.target.value}))} placeholder="Короткий контекст или оставьте пустым"/></label>)}</div><div className="quest-empty-actions"><button className="primary-button" disabled={busy||!restored} onClick={generatePlan}>{busy?<><LoaderCircle className="spin" size={15}/> Подбираю квесты…</>:<>Создать план <ArrowRight size={15}/></>}</button><button className="text-button" onClick={onOpenSettings}>Настройки модели</button></div><p className="quest-privacy">Для создания плана выбранной модели отправляются исходные оценки, отмеченные признаки для целевых сфер и сфер-опор (если они есть), необязательный контекст в полях выше и сохранённые заметки об опорах. Отметки выполнения квестов не отправляются. Не добавляйте лишние личные подробности.</p></div>}
    {!activeProgram&&!activeBatch&&<div className="quest-empty"><div className="quest-empty-icon"><CalendarDays size={20}/></div><div className="section-kicker">ИСТОРИЯ КВЕСТОВ</div><h2>Нет открытой партии</h2><p>Завершите новую партию оценок, чтобы создать связанные с ней квесты. Существующие планы можно открыть через список партий.</p></div>}
    {activeProgram&&<>
      <div className="quest-summary-bar"><div><span className="section-kicker">ФОКУС ЭТОЙ ПАРТИИ</span><strong>{activeFocusNames.join(' · ')}</strong><small>Сферы-опоры: {activeProgram.supportSphereIds.map(id=>sphereById[id].label).join(' · ')}</small></div><div className="quest-progress-count"><strong>{completedCount}</strong><span>выполнено</span></div><button className="quest-refresh" type="button" onClick={generatePlan} disabled={busy} aria-label="Пересоздать план этой партии"><RefreshCw size={14}/></button></div>
      <p className="quest-guidance">Квесты этой партии самостоятельны и могут выполняться параллельно с планами других партий. Отметка — наблюдение, а не оценка тебя.</p>
      {visibleHorizons.map(horizon=><section className="quest-horizon" key={horizon}><div className="quest-horizon-head"><div className="quest-horizon-icon">{horizon==='daily'?<Clock3 size={16}/>:<CalendarDays size={16}/>}</div><div><div className="section-kicker">{horizonDetails[horizon].eyebrow}</div><h2>{horizonDetails[horizon].label}</h2><p>{horizonDetails[horizon].description}</p></div></div><div className="quest-cards">{activeProgram.quests.filter(quest=>quest.horizon===horizon).map(quest=>{const sphere=sphereById[quest.sphereId];const last=latestCheckin(quest.id);const pending=last&&pendingAdjustment===last.id&&!activeProgram.adaptedCheckinIds.includes(last.id);return <article className="quest-card" key={quest.id}><div className="quest-card-meta"><span className="quest-sphere-icon">{sphere.icon}</span><span>{sphere.label}</span><span className="quest-time"><Clock3 size={12}/>{quest.minutes} мин</span></div><h3>{quest.title}</h3><p className="quest-action">{quest.action}</p><div className="quest-outcome"><span>ОЖИДАЕМЫЙ РЕЗУЛЬТАТ</span><p>{quest.expectedOutcome}</p><ol>{quest.checkpoints.map((checkpoint,index)=><li key={index}>{checkpoint}</li>)}</ol></div>{quest.optionalExtension&&<div className="quest-optional-extension"><div><strong>Дополнение · только если подходит</strong><span>ОТДЕЛЬНО ОТ ОСНОВНОГО КВЕСТА</span></div><p>{quest.optionalExtension}</p><dl><div><dt>Стоимость / возможные расходы</dt><dd>{quest.extensionCost}</dd></div><div><dt>Внешний контакт / доступность сервиса</dt><dd>{quest.extensionDependency??(quest.extensionNeedsContact?'Может потребоваться внешний контакт или запись.':'Внешнее взаимодействие не требуется.')}</dd></div><div><dt>Риск / условия</dt><dd>{quest.extensionRisk}</dd></div></dl></div>}<div className="quest-support-box"><span>СФЕРЫ-ОПОРЫ · {quest.supportSphereIds.every(id=>activeProgram.supportEvidenceBySphere[id])?'ОСНОВАНО НА ВАШИХ ЗАПИСЯХ':'ГИПОТЕЗА · ПРОВЕРЬТЕ С СОБОЙ'}</span><strong>{quest.supportSphereIds.map(id=>sphereById[id].label).join(' · ')}</strong><p>{quest.supportMechanism}</p></div><div className="quest-card-footer"><span>{performed(quest.id)>0?<><Check size={13}/> Выполнено {performed(quest.id)} раз</>:'Любой темп · без штрафов'}</span><div><button type="button" onClick={()=>setCheckin({quest,outcome:'done'})}>Отметить</button><button type="button" className="quest-skip-button" onClick={()=>setCheckin({quest,outcome:'skipped'})}>Не получилось</button></div></div>{pending&&<div className="quest-adjustment"><div><strong>Можно облегчить следующий шаг</strong><p>{last.outcome==='skipped'?'Этот вариант не подошёл сегодня.':'Отметка сохранена. С учётом сложности можно попробовать более лёгкий вариант:'} {quest.alternativeAction}</p></div><div><button type="button" onClick={()=>acceptAdjustment(last)}>Принять вариант</button><button type="button" className="quest-keep-button" onClick={()=>setPendingAdjustment(null)}>Оставить как есть</button></div></div>}{last&&!pending&&<div className="quest-last-checkin">Последняя отметка: {last.outcome==='done'?'выполнено':'пропущено'} · {new Date(last.createdAt).toLocaleDateString('ru-RU')}</div>}</article>})}</div></section>)}
      <div className="quest-footnote"><ShieldCheck size={14}/><span>Все партии и чек-ины сохраняются в этом браузере. Квесты — необязательные варианты для эксперимента, не диагноз и не обязательство.</span></div>
    </>}
    {error&&<div className="quest-error" role="alert"><span>{error}</span><button type="button" onClick={()=>setError('')}>Скрыть</button>{!activeProgram&&<button type="button" onClick={onOpenSettings}>Настройки</button>}</div>}
    {checkin&&<div className="modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setCheckin(null);}}><form className="quest-checkin-dialog" role="dialog" aria-modal="true" aria-labelledby="quest-checkin-title" onSubmit={saveCheckin}><button className="quest-dialog-close" type="button" onClick={()=>setCheckin(null)} aria-label="Закрыть"><X size={17}/></button><div className="section-kicker">КОРОТКАЯ ОТМЕТКА</div><h2 id="quest-checkin-title">{checkin.outcome==='done'?'Как прошло?':'Что помешало?'}</h2><p>{checkin.quest.title}</p><label className="quest-range-label" htmlFor="quest-difficulty">Насколько трудным был шаг? <strong>{difficulty}/5</strong></label><input id="quest-difficulty" type="range" min="1" max="5" value={difficulty} onChange={event=>setDifficulty(Number(event.target.value))}/><div className="quest-range-ends"><span>Легко</span><span>Тяжело</span></div><label className="quest-note-label" htmlFor="quest-note">Короткая заметка · необязательно</label><textarea id="quest-note" maxLength={180} value={note} onChange={event=>setNote(event.target.value)} placeholder="Что заметил(а) по ходу?"/><div className="quest-dialog-actions"><button className="text-button" type="button" onClick={()=>setCheckin(null)}>Отмена</button><button className="primary-button" type="submit">Сохранить отметку <Check size={14}/></button></div></form></div>}
  </section>;
}
