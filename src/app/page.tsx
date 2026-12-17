'use client';

import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, Check, Compass, Crosshair, KeyRound, RotateCcw, ShieldCheck, Waves } from 'lucide-react';
import { AssessmentPrompt, AssessmentResponse, AssessmentResult, pickRandomSpheres, SPHERES, SphereId } from '@/lib/assessment';
import { DeepAuditPanel } from '@/components/deep-audit';
import { QuestPlanner } from '@/components/quest-planner';
import { LLMSettingsDialog } from '@/components/llm-settings';
import { DEFAULT_SETTINGS, LLMClientSettings, PROVIDERS, SETTINGS_STORAGE_KEY } from '@/lib/llm-client';

type Scores = Record<SphereId, number>;
type Answer = AssessmentResponse;
type ResultPayload = {strengths:SphereId[];bottlenecks:SphereId[];selectedSphereIds?:SphereId[];surfaceSphereIds?:SphereId[];declaredScores?:Partial<Record<SphereId,number>>;results:AssessmentResult[];overall:number;completedAt?:string;persisted?:boolean;userId?:string};
type AssessmentBatch = {id:string;completedAt:string;scores:Partial<Record<SphereId,number>>;rankingScores?:Partial<Record<SphereId,number>>;strengths:SphereId[];bottlenecks:SphereId[];supportEvidence?:Partial<Record<SphereId,string>>;selectedIndicatorsBySphere?:Partial<Record<SphereId,string[]>>};
const ASSESSMENT_BATCHES_KEY='sextant.assessment-batches.v1';
type Phase = 'intro'|'survey'|'indicators'|'results';
const initialScores = Object.fromEntries(SPHERES.map(s=>[s.id,5])) as Scores;
const labels:Record<SphereId,string> = Object.fromEntries(SPHERES.map(s=>[s.id,s.label])) as Record<SphereId,string>;

export default function Home() {
  const [phase,setPhase]=useState<Phase>('intro');
  const [scores,setScores]=useState<Scores>(initialScores);
  const [selectedSphereIds,setSelectedSphereIds]=useState<SphereId[]>([]);
  const [prompts,setPrompts]=useState<AssessmentPrompt[]>([]);
  const [answers,setAnswers]=useState<Record<string,Answer>>({});
  const [questionIndex,setQuestionIndex]=useState(0);
  const [result,setResult]=useState<ResultPayload|null>(null);
  const [selectedSphere,setSelectedSphere]=useState<SphereId|null>(null);
  const [settings,setSettings]=useState<LLMClientSettings>(DEFAULT_SETTINGS);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [showDeepAudit,setShowDeepAudit]=useState(false);
  const [showQuestPlanner,setShowQuestPlanner]=useState(false);
  const [hasQuestHistory,setHasQuestHistory]=useState(false);
  const [depthAudited,setDepthAudited]=useState<SphereId[]>([]);
  const [auditSummaries,setAuditSummaries]=useState<Partial<Record<SphereId,string>>>({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [progressRestored,setProgressRestored]=useState(false);
  const [assessmentHistoryLoaded,setAssessmentHistoryLoaded]=useState(false);
  const [assessedSphereIds,setAssessedSphereIds]=useState<SphereId[]>([]);
  const [sphereBatchError,setSphereBatchError]=useState('');

  const progress = phase==='intro'?0:phase==='survey'?1:2;
  const activeDetail = result?.results.find(x=>x.sphereId===selectedSphere) ?? result?.results[0];
  const current = prompts[questionIndex];
  const currentBatchScores=useMemo(()=>{
    if(!result)return {};
    const ids=result.selectedSphereIds??Object.keys(result.declaredScores??{}).filter((id):id is SphereId=>SPHERES.some(sphere=>sphere.id===id));
    return Object.fromEntries(ids.filter(id=>typeof result.declaredScores?.[id]==='number').map(id=>[id,result.declaredScores![id]!])) as Partial<Record<SphereId,number>>;
  },[result]);
  const currentRankingScores=useMemo(()=>{
    const ranked={...currentBatchScores};
    const ids=new Set(result?.selectedSphereIds??Object.keys(currentBatchScores));
    result?.results.forEach(item=>{if(ids.has(item.sphereId))ranked[item.sphereId]=item.score;});
    return ranked;
  },[currentBatchScores,result]);
  useEffect(()=>{
    try{
      const stored=localStorage.getItem(SETTINGS_STORAGE_KEY);
      if(stored){
        const parsed=JSON.parse(stored) as Partial<LLMClientSettings>;
        if((parsed.provider==='hydra'||parsed.provider==='openrouter'||parsed.provider==='routerai')&&typeof parsed.model==='string'&&parsed.keys){
          const restoredModel=parsed.provider==='openrouter'&&parsed.model==='nvidia/nemotron-3.5-super-vl:free'?PROVIDERS.openrouter.defaultModel:parsed.model;
          setSettings({provider:parsed.provider,model:restoredModel,keys:{hydra:typeof parsed.keys.hydra==='string'?parsed.keys.hydra:'',openrouter:typeof parsed.keys.openrouter==='string'?parsed.keys.openrouter:'',routerai:typeof parsed.keys.routerai==='string'?parsed.keys.routerai:''}});
        }
      }
    }catch{}
  },[]);
  useEffect(()=>{
    try{
      const archive=JSON.parse(localStorage.getItem('sextant.quests.archive.v2')??'null') as {programs?:unknown[]}|null;
      const batches=JSON.parse(localStorage.getItem(ASSESSMENT_BATCHES_KEY)??'[]') as unknown[];
      const hasHistory=Boolean(archive&&Array.isArray(archive.programs)&&archive.programs.length>0)||(Array.isArray(batches)&&batches.length>0)||Array.from({length:localStorage.length},(_,index)=>localStorage.key(index)).some(key=>key?.startsWith('sextant.quests.v1.'));
      setHasQuestHistory(hasHistory);
    }catch{}
  },[]);
  useEffect(()=>{
    try{
      const batches=JSON.parse(localStorage.getItem(ASSESSMENT_BATCHES_KEY)??'[]') as AssessmentBatch[];
      const ids=Array.isArray(batches)?batches.flatMap(batch=>Object.keys(batch?.scores??{})).filter((id):id is SphereId=>SPHERES.some(sphere=>sphere.id===id)):[];
      setAssessedSphereIds([...new Set(ids)]);
    }catch{}
    setAssessmentHistoryLoaded(true);
  },[]);
  useEffect(()=>{
    try{
      const raw=localStorage.getItem('sextant.assessment-progress.v2');
      if(raw){
        const saved=JSON.parse(raw) as Record<string,unknown>;
        if(saved.version===2||saved.version===3){
          const rawPhase=String(saved.phase);
          const savedPhase=(rawPhase==='dilemmas'?(saved.version===2?'survey':'indicators'):rawPhase) as Phase;
          if(['intro','survey','indicators','results'].includes(String(savedPhase)))setPhase(savedPhase);
          if(saved.scores&&typeof saved.scores==='object')setScores({...initialScores,...saved.scores as Partial<Scores>});
          if(Array.isArray(saved.selectedSphereIds))setSelectedSphereIds(saved.selectedSphereIds.filter((id):id is SphereId=>SPHERES.some(sphere=>sphere.id===id)).slice(0,8));
          if(saved.version===3&&Array.isArray(saved.prompts))setPrompts(saved.prompts as AssessmentPrompt[]);
          if(saved.version===3&&saved.answers&&typeof saved.answers==='object')setAnswers(saved.answers as Record<string,Answer>);
          if(saved.version===3&&Number.isInteger(saved.questionIndex))setQuestionIndex(Math.max(0,Math.min(3,Number(saved.questionIndex))));
          if(saved.result&&typeof saved.result==='object')setResult(saved.result as ResultPayload);
          if(saved.selectedSphere&&SPHERES.some(sphere=>sphere.id===saved.selectedSphere))setSelectedSphere(saved.selectedSphere as SphereId);
          if(typeof saved.showDeepAudit==='boolean')setShowDeepAudit(saved.showDeepAudit);
          if(Array.isArray(saved.depthAudited))setDepthAudited(saved.depthAudited.filter((id):id is SphereId=>SPHERES.some(sphere=>sphere.id===id)));
          if(saved.auditSummaries&&typeof saved.auditSummaries==='object')setAuditSummaries(saved.auditSummaries as Partial<Record<SphereId,string>>);
        }
      }
    }catch{}
    setProgressRestored(true);
  },[]);
  useEffect(()=>{
    if(!progressRestored)return;
    try{
      if(phase==='intro'&&!result){localStorage.removeItem('sextant.assessment-progress.v2');return;}
      localStorage.setItem('sextant.assessment-progress.v2',JSON.stringify({version:3,phase,scores,selectedSphereIds,prompts,answers,questionIndex,result,selectedSphere,showDeepAudit,depthAudited,auditSummaries,savedAt:new Date().toISOString()}));
    }catch{}
  },[progressRestored,phase,scores,selectedSphereIds,prompts,answers,questionIndex,result,selectedSphere,showDeepAudit,depthAudited,auditSummaries]);
  useEffect(()=>{
    if(!progressRestored||phase!=='results'||!result?.completedAt)return;
    const ids=result.selectedSphereIds??Object.keys(result.declaredScores??{}).filter((id):id is SphereId=>SPHERES.some(sphere=>sphere.id===id));
    const scoresForBatch=Object.fromEntries(ids.filter(id=>typeof result.declaredScores?.[id]==='number').map(id=>[id,result.declaredScores![id]!])) as Partial<Record<SphereId,number>>;
    const rankingScores={...scoresForBatch,...Object.fromEntries(result.results.map(item=>[item.sphereId,item.score]))} as Partial<Record<SphereId,number>>;
    const rankedSpheres=Object.entries(rankingScores).filter((entry):entry is [string,number]=>typeof entry[1]==='number').sort((a,b)=>a[1]-b[1]);
    const batchBottlenecks=rankedSpheres.slice(0,2).map(([id])=>id as SphereId);
    const batchStrengths=rankedSpheres.slice(-2).reverse().map(([id])=>id as SphereId);
    const supportEvidence=Object.fromEntries(batchStrengths.flatMap(id=>typeof auditSummaries[id]==='string'&&auditSummaries[id].trim()?[ [id,auditSummaries[id]!] ]:[])) as Partial<Record<SphereId,string>>;
    const selectedIndicatorsBySphere=Object.fromEntries(result.results.filter(item=>item.selectedIndicators?.length).map(item=>[item.sphereId,item.selectedIndicators])) as Partial<Record<SphereId,string[]>>;
    const batch:AssessmentBatch={id:result.completedAt,completedAt:result.completedAt,scores:scoresForBatch,rankingScores,strengths:batchStrengths,bottlenecks:batchBottlenecks,supportEvidence,selectedIndicatorsBySphere};
    try{
      const saved=JSON.parse(localStorage.getItem(ASSESSMENT_BATCHES_KEY)??'[]') as AssessmentBatch[];
      const batches=Array.isArray(saved)?saved.filter(item=>item&&typeof item.id==='string'):[ ];
      const existing=batches.findIndex(item=>item.id===batch.id);
      if(existing>=0)batches[existing]=batch;else batches.push(batch);
      localStorage.setItem(ASSESSMENT_BATCHES_KEY,JSON.stringify(batches));
    }catch{try{localStorage.setItem(ASSESSMENT_BATCHES_KEY,JSON.stringify([batch]));}catch{}}
    const newlyAssessed=Object.keys(scoresForBatch).filter((id):id is SphereId=>SPHERES.some(sphere=>sphere.id===id));
    setAssessedSphereIds(previous=>[...new Set([...previous,...newlyAssessed])]);
    setHasQuestHistory(true);
  },[progressRestored,phase,result,auditSummaries]);
  function saveSettings(next:LLMClientSettings){
    setSettings(next);
    try{localStorage.setItem(SETTINGS_STORAGE_KEY,JSON.stringify(next));}catch{}
    setSettingsOpen(false);
  }
  const remainingSpheres=SPHERES.length-assessedSphereIds.length;
  const activeSelectedIndicators=activeDetail?.selectedIndicators??[];
  const adjustmentSign=(activeDetail?.adjustment??0)>0?'+':'';
  const beginSurvey=()=>{
    const nextBatch=pickRandomSpheres(8,assessedSphereIds);
    if(nextBatch.length!==8){setSphereBatchError(remainingSpheres===0?'Все 24 сферы уже оценены. Чтобы начать новый цикл, нажмите «Сбросить прогресс».':'Для следующей партии нужно восемь новых сфер, но осталось меньше восьми.');return;}
    setSphereBatchError('');setSelectedSphereIds(nextBatch);setPhase('survey');
  };
  async function submitScores(){
    setBusy(true);setError('');
    try { const response=await fetch('/api/assessment/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scores:Object.fromEntries(selectedSphereIds.map(id=>[id,scores[id]]))})}); const data=await response.json(); if(!response.ok)throw new Error(data.error); setPrompts(data.prompts);setAnswers(Object.fromEntries((data.prompts as AssessmentPrompt[]).map(prompt=>[prompt.id,{sphereId:prompt.sphereId,promptId:prompt.id,selectedIndicatorIds:[]}])));setQuestionIndex(0);setPhase('indicators'); }
    catch(e){setError(e instanceof Error?e.message:'Не удалось начать проверку. Попробуйте ещё раз.');}
    finally{setBusy(false);}
  }
  function toggleIndicator(indicatorId:string) { if(!current)return;setAnswers(previous=>{const existing=previous[current.id]??{sphereId:current.sphereId,promptId:current.id,selectedIndicatorIds:[]};const selected=existing.selectedIndicatorIds.includes(indicatorId)?existing.selectedIndicatorIds.filter(id=>id!==indicatorId):[...existing.selectedIndicatorIds,indicatorId];return {...previous,[current.id]:{...existing,selectedIndicatorIds:selected}};}); }
  async function submitAnswers(){
    setBusy(true);setError('');
    try {const response=await fetch('/api/assessment/start',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({scores:Object.fromEntries(selectedSphereIds.map(id=>[id,scores[id]])),selectedSphereIds,strengths:prompts.filter(prompt=>prompt.polarity==='strength').map(prompt=>prompt.sphereId),bottlenecks:prompts.filter(prompt=>prompt.polarity==='bottleneck').map(prompt=>prompt.sphereId),answers:prompts.map(prompt=>answers[prompt.id]??{sphereId:prompt.sphereId,promptId:prompt.id,selectedIndicatorIds:[]})})});const data=await response.json();if(!response.ok)throw new Error(data.error);setResult(data);setSelectedSphere(data.results[0]?.sphereId??null);setShowDeepAudit(false);setShowQuestPlanner(false);setDepthAudited([]);setAuditSummaries({});setPhase('results');}
    catch(e){setError(e instanceof Error?e.message:'Не удалось рассчитать результат. Попробуйте ещё раз.');}
    finally{setBusy(false);}
  }
  function resetProgress(){
    if(!window.confirm('Сбросить весь прогресс в этом браузере — оценки, партии, текущий тест, квесты, отметки и аудит? Настройки модели и API-ключи сохранятся. Уже записанные данные в журнале сервера эта кнопка не удаляет.'))return;
    try{
      const progressKeys=Array.from({length:localStorage.length},(_,index)=>localStorage.key(index)).filter((key):key is string=>Boolean(key?.startsWith('sextant.')&&key!==SETTINGS_STORAGE_KEY));
      progressKeys.forEach(key=>localStorage.removeItem(key));
    }catch{
      setError('Не удалось полностью очистить прогресс браузера. Проверьте настройки хранения сайта и попробуйте ещё раз.');
      return;
    }
    setPhase('intro');setScores(initialScores);setSelectedSphereIds([]);setResult(null);setAnswers({});setPrompts([]);setQuestionIndex(0);setError('');setSelectedSphere(null);setShowDeepAudit(false);setShowQuestPlanner(false);setHasQuestHistory(false);setAssessedSphereIds([]);setAssessmentHistoryLoaded(true);setDepthAudited([]);setAuditSummaries({});setSphereBatchError('');setBusy(false);setSettingsOpen(false);
  }

  return <main className="app-shell">
    <header className="topbar">
      <a className="brand" href="/"><span className="brand-mark"><Compass size={20} strokeWidth={1.8}/></span><span>SEXTANT<span className="brand-dot">.</span></span></a>
      <div className="topbar-actions">{hasQuestHistory&&<button className="quest-nav-button" onClick={()=>{setShowDeepAudit(false);setShowQuestPlanner(true);}}><Waves size={13}/><span>Квесты</span></button>}<button className="llm-top-button" onClick={()=>setSettingsOpen(true)}><KeyRound size={14}/><span>Модель · {PROVIDERS[settings.provider].label}</span></button><button className="reset-progress-button" onClick={resetProgress}><RotateCcw size={14}/><span>Сбросить прогресс</span></button></div>
    </header>
    <div className="page-wrap">
      <div className="stepper" aria-label="Этапы">
        <div className={`step ${progress>=1?'step-active':''} ${phase==='survey'?'step-current':''}`}><span className="step-number">{progress>1?<Check size={13}/>: '01'}</span><span>Оценки</span></div><span className="step-connector"/>
        <div className={`step ${progress>=2?'step-active':''} ${phase==='indicators'?'step-current':''}`}><span className="step-number">{phase==='results'?<Check size={13}/>: '02'}</span><span>Признаки</span></div><span className="step-connector"/>
        <div className={`step ${phase==='results'?'step-active step-current':''}`}><span className="step-number">03</span><span>Результат</span></div>
      </div>

      {phase==='intro'&&!showQuestPlanner&&<section className="intro-layout">
        <div className="intro-main"><div className="intro-kicker">24 СФЕРЫ · ПАРТИИ ПО 8 · БЕЗ ПОВТОРОВ</div><h2>Карта жизненных<br/><em>сфер.</em></h2><p className="intro-text">Оценивай сферы партиями по восемь: уже оценённые не повторяются в текущем цикле. «Сбросить прогресс» удаляет оценки, партии, квесты и отметки из этого браузера; настройки модели сохраняются.</p>{assessmentHistoryLoaded&&remainingSpheres>=8&&<button className="primary-button" onClick={beginSurvey}>Начать партию · 8 новых сфер <ArrowRight size={16}/></button>}{assessmentHistoryLoaded&&remainingSpheres<8&&<div className="sphere-cycle-complete"><Check size={15}/><span>{remainingSpheres===0?'Все 24 сферы уже оценены. Чтобы начать новый цикл, нажмите «Сбросить прогресс».':'Для новой партии нужно 8 неоценённых сфер; осталось: '+remainingSpheres+'.'}</span></div>}{sphereBatchError&&<div className="error-message">{sphereBatchError}</div>}<div className="privacy-note"><ShieldCheck size={14}/> Без регистрации · ответы используются для расчёта результата</div></div>
      </section>}

      {phase==='survey'&&!showQuestPlanner&&<section className="survey-section"><div className="section-heading"><div><div className="section-kicker">ЭТАП А · ЭКСПРЕСС-СРЕЗ</div><h2>Как ощущается <em>сейчас?</em></h2><p>Оцени 8 новых сфер: завершённые партии не повторяются. Ранг считается внутри этой партии; 5/10 может войти в топ-2, если другие оценки ниже.</p></div><div className="survey-count"><strong>08</strong><span>НОВЫХ В ПАРТИИ</span></div></div><div className="scale-legend"><span>1 — почти не опора</span><span>10 — ощущаю устойчивость</span></div><div className="sphere-grid">{SPHERES.filter(sphere=>selectedSphereIds.includes(sphere.id)).map((sphere,index)=><article className="sphere-card" key={sphere.id}><div className="sphere-card-top"><span className="sphere-index">{String(index+1).padStart(2,'0')}</span><span className="sphere-glyph">{sphere.icon}</span><span className="slider-value">{scores[sphere.id]}<small>/10</small></span></div><h3>{sphere.label}</h3><p>{sphere.description}</p><input aria-label={`Оценка: ${sphere.label}`} type="range" min="1" max="10" step="1" value={scores[sphere.id]} onChange={e=>setScores(prev=>({...prev,[sphere.id]:Number(e.target.value)}))} style={{'--range-fill':`${(scores[sphere.id]-1)/9*100}%`} as React.CSSProperties}/><div className="range-labels"><span>1</span><span>10</span></div></article>)}</div>{error&&<div className="error-message">{error}</div>}<div className="survey-footer"><button className="text-button" onClick={()=>setPhase('intro')}><ArrowLeft size={15}/> Назад</button><span className="footer-hint">Автосохранение в этом браузере</span><button className="primary-button" disabled={busy} onClick={submitScores}>{busy?'Собираю срез…':'Перейти к признакам'} <ArrowRight size={16}/></button></div></section>}

      {phase==='indicators'&&!showQuestPlanner&&current&&<section className="dilemma-layout"><div className="dilemma-sidebar"><div className="section-kicker">ЭТАП Б · ПРИЗНАКИ</div><h2>Уточнение<br/><em>признаками.</em></h2><p>Выбери признаки, которые часто описывают твой опыт в этой сфере. Это не диагноз и не обязательный перечень.</p><div className="dilemma-progress-label"><span>ПРОГРЕСС</span><strong>{String(questionIndex+1).padStart(2,'0')} <i>/ 04</i></strong></div><div className="progress-track"><span style={{width:`${(questionIndex+1)/4*100}%`}}/></div><div className="target-list">{[...new Set(prompts.map(prompt=>prompt.sphereId))].map(id=><span key={id} className={`target-chip ${id===current.sphereId?'target-current':''}`}><span/>{labels[id]}</span>)}</div><div className="sidebar-note"><Waves size={17}/><span>Отмечай только то, что действительно часто встречается в твоём опыте. Можно ничего не выбрать.</span></div></div><div className="question-area"><div className="question-meta"><span className="question-number">ПОЛЮС {String(questionIndex+1).padStart(2,'0')}</span><span className={`polarity-tag ${current.polarity==='strength'?'tag-strength':'tag-bottleneck'}`}>{current.polarity==='strength'?'СИЛЬНЫЙ ПОЛЮС':'СЛАБЫЙ ПОЛЮС'}</span></div><div className="question-sphere">{SPHERES.find(s=>s.id===current.sphereId)?.icon} {labels[current.sphereId]}</div><h2 className="question-title">{current.prompt}</h2><p className="indicator-help">Отметь подходящие признаки, которые часто описывают тебя. 0 отметок — сдвиг до 0,6 к середине; 6 — до 0,9 к выбранному полюсу. Промежуточные отметки плавно смешивают оба эффекта.</p><div className="indicator-count">Выбрано {answers[current.id]?.selectedIndicatorIds.length??0} из {current.indicators.length}</div><div className="indicator-list">{current.indicators.map((indicator,index)=>{const checked=answers[current.id]?.selectedIndicatorIds.includes(indicator.id)??false;return <label key={indicator.id} className={`indicator-option ${checked?'indicator-selected':''}`}><input type="checkbox" checked={checked} onChange={()=>toggleIndicator(indicator.id)}/><span className="answer-index">{String(index+1).padStart(2,'0')}</span><span>{indicator.text}</span><span className="indicator-check">{checked&&<Check size={13}/>}</span></label>})}</div>{error&&<div className="error-message">{error}</div>}<div className="question-footer"><button className="text-button" onClick={()=>questionIndex===0?setPhase('survey'):setQuestionIndex(questionIndex-1)}><ArrowLeft size={15}/> Назад</button><span className="autosave-label"><span/> ЗАПИСАН В СЕАНС</span>{questionIndex<3?<button className="primary-button" onClick={()=>setQuestionIndex(questionIndex+1)}>Дальше <ArrowRight size={16}/></button>:<button className="primary-button" disabled={busy} onClick={submitAnswers}>{busy?'Сверяю ответы…':'Собрать сводку'} <ArrowRight size={16}/></button>}</div></div></section>}

      {showQuestPlanner&&<QuestPlanner assessmentId={result?.completedAt??''} scores={currentBatchScores} rankingScores={currentRankingScores} strengths={result?.strengths??[]} supportEvidence={auditSummaries} hasCurrentBatch={Boolean(result?.completedAt)} settings={settings} onBack={()=>setShowQuestPlanner(false)} onOpenSettings={()=>setSettingsOpen(true)} onArchiveUpdated={()=>setHasQuestHistory(true)}/> }
      {phase==='results'&&result&&!showQuestPlanner&&<section className="results-layout"><div className="graph-panel"><div className="panel-head"><div><div className="section-kicker">ТВОЯ КАРТА · 24 СФЕРЫ</div><h2>Ресурсный <em>контур.</em></h2></div><div className="active-count">8 оценок · 4 уточнены признаками</div></div><div className="graph-wrap"><LifeGraph result={result} selected={selectedSphere} onSelect={setSelectedSphere} depthAudited={depthAudited}/><div className="graph-legend"><span><i className="legend-active"/> ACTIVE</span><span><i className="legend-audited"/> ACTIVE_DEEP</span><span><i className="legend-surface"/> SURFACE</span><span><i className="legend-locked"/> LOCKED / FOG</span></div></div><div className="graph-insight"><span className="insight-icon"><Crosshair size={17}/></span><div><div className="profile-title"><strong>{activeDetail?.calibration.title ?? 'Калибровочный профиль'}</strong><span>{activeDetail?.calibration.band} / 100 · {activeDetail?.calibration.level}</span></div><p>{activeDetail?.calibration.description}</p><small className="profile-insight">{activeDetail?.insight}</small>{activeSelectedIndicators.length>0&&<div className="indicator-feedback"><span>ОТМЕЧЕННЫЕ ПРИЗНАКИ · {activeDetail?.indicatorCount??activeSelectedIndicators.length}/6</span><ul>{activeSelectedIndicators.map(item=><li key={item}>{item}</li>)}</ul></div>}{activeDetail&&auditSummaries[activeDetail.sphereId]&&<div className="audited-summary"><span>ПРОВЕРКА ЗАВЕРШЕНА</span><p>{auditSummaries[activeDetail.sphereId]}</p></div>}</div></div><div className="graph-bottom"><span><Activity size={13}/> ИНДЕКС КАРТЫ</span><strong>{result.overall}<small> / 10</small></strong><span className="graph-bottom-note">На основе 4 уточнённых сфер</span></div></div>
      <aside className="journal-panel stage-one-journal" style={{display:showDeepAudit?'none':undefined}}><div className="journal-top"><div className="section-kicker">СВОДКА</div><span className="journal-status">ГОТОВО</span></div><h2>Результаты</h2><p className="journal-lead">Отмеченные признаки уточнили оценки. Это ориентир для размышления, не диагноз.</p><div className="summary-numbers"><div><span className="summary-label"><i className="green-dot"/> ЗАЯВЛЕННЫЕ СИЛЫ</span><strong>{result.strengths.map(id=>labels[id]).join(' · ')}</strong></div><div><span className="summary-label"><i className="red-dot"/> ТОЧКИ НАПРЯЖЕНИЯ</span><strong>{result.bottlenecks.map(id=>labels[id]).join(' · ')}</strong></div></div><div className="selected-scoreboard"><div className="section-kicker">ВСЕ 8 ИСХОДНЫХ ОЦЕНОК · ШКАЛА 1–10</div><p>Ранг считается относительно этих восьми сфер. Поэтому 5/10 может попасть в топ-2, если остальные оценки ниже; при равенстве выбор случайный.</p><div className="selected-score-list">{(result.selectedSphereIds??[]).map(sphereId=>{const scored=result.results.find(item=>item.sphereId===sphereId);const score=result.declaredScores?.[sphereId]??scored?.declared;return <div className="selected-score-row" key={sphereId}><strong>{labels[sphereId]}</strong><span className={scored?`selected-score-tag ${scored.polarity==='strength'?'tag-strength':'tag-bottleneck'}`:'selected-score-tag tag-surface'}>{scored?(scored.polarity==='strength'?'ТОП-2 СИЛЫ':'ТОП-2 ТРЕНИЯ'):'ПОВЕРХНОСТЬ'}</span><b>{score??'—'}<small>/10</small></b></div>})}</div><small>Признаками уточнены две наивысшие и две наинизшие оценки. Четыре остальные не пропали: их оценки видны в таблице и участвуют в ранжировании.</small></div><div className="journal-divider"/><div className="entry-list">{result.results.map(item=><button key={item.sphereId} onClick={()=>setSelectedSphere(item.sphereId)} className={`entry-row ${selectedSphere===item.sphereId?'entry-selected':''}`}><span className={`entry-bullet ${item.polarity==='strength'?'bullet-green':'bullet-red'}`}/><span className="entry-text"><strong>{labels[item.sphereId]}</strong><small>{item.insight}</small></span><span className="entry-score">{item.score.toFixed(1)}<small>/10</small></span></button>)}</div><div className="confidence-card"><div className="confidence-icon"><ShieldCheck size={16}/></div><p><strong>Корректировка самооценки</strong><span>{activeDetail?.indicatorCount??0} из 6 признаков · сдвиг {adjustmentSign}{(activeDetail?.adjustment??0).toFixed(1)} балла</span></p><span className="confidence-value">{activeDetail?.indicatorCount??0}<small>/6</small></span></div><button className="primary-button quest-launch-button" onClick={()=>{setShowDeepAudit(false);setShowQuestPlanner(true);}}><Waves size={15}/> Открыть планы квестов <ArrowRight size={15}/></button><button className="primary-button deep-audit-launch" onClick={()=>setShowDeepAudit(true)}><Waves size={15}/> Начать калибровку полярностей <ArrowRight size={15}/></button></aside><DeepAuditPanel result={result} settings={settings} visible={showDeepAudit} onOpenSettings={()=>setSettingsOpen(true)} onBackToSummary={()=>setShowDeepAudit(false)} onAuditComplete={summaries=>{setAuditSummaries(summaries);setDepthAudited(Object.keys(summaries) as SphereId[]);}}/></section>}
    </div>
    <LLMSettingsDialog open={settingsOpen} value={settings} onClose={()=>setSettingsOpen(false)} onSave={saveSettings}/>
  </main>;
}

function LifeGraph({result,selected,onSelect,depthAudited}:{result:ResultPayload;selected:SphereId|null;onSelect:(id:SphereId)=>void;depthAudited:SphereId[]}) {
  const points=useMemo(()=>SPHERES.map((sphere,index)=>{const angle=(-90+index*15)*Math.PI/180;return {sphere,x:360+Math.cos(angle)*285,y:260+Math.sin(angle)*195};}),[]);
  const active=points.filter(p=>result.results.some(r=>r.sphereId===p.sphere.id));
  const activeSet=new Set(active.map(p=>p.sphere.id));
  const surfaceSet=new Set(result.selectedSphereIds??[]);
  const colorFor=(id:SphereId)=>{const score=result.results.find(r=>r.sphereId===id)?.score??0;return score>=7.1?'#b5d87b':score>=4.5?'#eccb72':'#e28772';};
  return <svg className="life-graph" viewBox="0 0 720 520" role="img" aria-label="Граф 24 жизненных сфер с уровнями видимости">
    <defs><radialGradient id="orb"><stop stopColor="#d6ef89" stopOpacity=".12"/><stop offset="1" stopColor="#d6ef89" stopOpacity="0"/></radialGradient><filter id="glow"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    <circle cx="360" cy="260" r="220" fill="none" stroke="#d5ddce" strokeOpacity=".42" strokeDasharray="2 6"/><circle cx="360" cy="260" r="150" fill="none" stroke="#d5ddce" strokeOpacity=".36"/><circle cx="360" cy="260" r="80" fill="none" stroke="#d5ddce" strokeOpacity=".28"/><path d="M140 260H580M360 40V480" stroke="#d5ddce" strokeOpacity=".34"/>
    {active.map((point,index)=>{const next=active[(index+1)%active.length];return <g key={`edge-${point.sphere.id}`}><line x1={point.x} y1={point.y} x2={next.x} y2={next.y} className="graph-edge"/><line x1={point.x} y1={point.y} x2={next.x} y2={next.y} className="graph-edge-flow"/></g>})}
    <circle cx="360" cy="260" r="58" fill="url(#orb)"/><circle cx="360" cy="260" r="39" fill="#fffef9" stroke="#dfe3d8"/><text x="360" y="255" textAnchor="middle" className="graph-core-label">SEXTANT</text><text x="360" y="273" textAnchor="middle" className="graph-core-sub">ТЫ ЗДЕСЬ</text>
    {points.map(({sphere,x,y})=>{
      const isActive=activeSet.has(sphere.id);
      const isSurface=!isActive&&surfaceSet.has(sphere.id);
      const score=result.results.find(r=>r.sphereId===sphere.id)?.score;
      const picked=selected===sphere.id;
      const isAudited=depthAudited.includes(sphere.id);
      return <g key={sphere.id} onClick={()=>isActive&&onSelect(sphere.id)} className={isActive?'graph-node-active':isSurface?'graph-node-surface':'graph-node-locked'} role={isActive?'button':undefined} tabIndex={isActive?0:undefined} onKeyDown={e=>{if(isActive&&(e.key==='Enter'||e.key===' '))onSelect(sphere.id)}}>
        {isActive&&<><title>{sphere.label}: {isAudited?'ACTIVE_DEEP':'ACTIVE'}</title>{isAudited&&<circle cx={x} cy={y} r="29" fill="none" stroke="#4d7655" strokeWidth="1.6" className="depth-ring"/>}<circle cx={x} cy={y} r="26" fill={colorFor(sphere.id)} opacity=".12"/><circle cx={x} cy={y} r="18" fill="#fffef9" stroke={colorFor(sphere.id)} strokeWidth={picked?2.5:1.4} className={picked?'node-picked':''} filter={picked?'url(#glow)':undefined}/><text x={x} y={y+4} textAnchor="middle" className="graph-node-icon" fill={colorFor(sphere.id)}>{sphere.icon}</text><text x={x} y={y+33} textAnchor="middle" className="graph-label">{sphere.label}</text><text x={x} y={y+45} textAnchor="middle" className="graph-score">{score?.toFixed(1)} / 10</text>{isAudited&&<g><circle cx={x+15} cy={y-15} r="6" fill="#4d7655" stroke="#fffef9" strokeWidth="1.5"/><text x={x+15} y={y-12.5} textAnchor="middle" className="depth-badge">2</text></g>}</>}
        {isSurface&&<><title>{sphere.label}: SURFACE</title><circle cx={x} cy={y} r="9" fill="#f6edcf" stroke="#cdb878" strokeWidth="1.3"/></>}
        {!isActive&&!isSurface&&<><title>{sphere.label}: LOCKED / FOG</title><circle cx={x} cy={y} r="6" fill="#e8e9e2" stroke="#d6d9cf"/><text x={x} y={y+19} textAnchor="middle" className="locked-label">·</text></>}
      </g>})}
  </svg>;
}
