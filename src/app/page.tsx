'use client';

import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, Check, ChevronDown, CircleHelp, Compass, Crosshair, KeyRound, RotateCcw, ShieldCheck, Sparkles, Waves } from 'lucide-react';
import { AssessmentResult, Dilemma, SPHERES, SphereId } from '@/lib/assessment';
import { DeepAuditPanel } from '@/components/deep-audit';
import { LLMSettingsDialog } from '@/components/llm-settings';
import { DEFAULT_SETTINGS, LLMClientSettings, PROVIDERS, SETTINGS_STORAGE_KEY } from '@/lib/llm-client';

type Scores = Record<SphereId, number>;
type Answer = { sphereId:SphereId; dilemmaId:string; answerId:string; weight:number };
type ResultPayload = {strengths:SphereId[];bottlenecks:SphereId[];results:AssessmentResult[];overall:number;completedAt?:string;persisted?:boolean;userId?:string};
type Phase = 'intro'|'survey'|'dilemmas'|'results';
const initialScores = Object.fromEntries(SPHERES.map(s=>[s.id,5])) as Scores;
const labels:Record<SphereId,string> = Object.fromEntries(SPHERES.map(s=>[s.id,s.label])) as Record<SphereId,string>;

export default function Home() {
  const [phase,setPhase]=useState<Phase>('intro');
  const [scores,setScores]=useState<Scores>(initialScores);
  const [dilemmas,setDilemmas]=useState<Dilemma[]>([]);
  const [answers,setAnswers]=useState<Record<string,Answer>>({});
  const [questionIndex,setQuestionIndex]=useState(0);
  const [result,setResult]=useState<ResultPayload|null>(null);
  const [selectedSphere,setSelectedSphere]=useState<SphereId|null>(null);
  const [settings,setSettings]=useState<LLMClientSettings>(DEFAULT_SETTINGS);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [showDeepAudit,setShowDeepAudit]=useState(false);
  const [depthAudited,setDepthAudited]=useState<SphereId[]>([]);
  const [auditSummaries,setAuditSummaries]=useState<Partial<Record<SphereId,string>>>({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [progressRestored,setProgressRestored]=useState(false);

  const progress = phase==='intro'?0:phase==='survey'?1:2;
  const activeDetail = result?.results.find(x=>x.sphereId===selectedSphere) ?? result?.results[0];
  const current = dilemmas[questionIndex];
  useEffect(()=>{
    try{
      const stored=localStorage.getItem(SETTINGS_STORAGE_KEY);
      if(stored){
        const parsed=JSON.parse(stored) as Partial<LLMClientSettings>;
        if((parsed.provider==='hydra'||parsed.provider==='openrouter'||parsed.provider==='routerai')&&typeof parsed.model==='string'&&parsed.keys){
          setSettings({provider:parsed.provider,model:parsed.model,keys:{hydra:typeof parsed.keys.hydra==='string'?parsed.keys.hydra:'',openrouter:typeof parsed.keys.openrouter==='string'?parsed.keys.openrouter:'',routerai:typeof parsed.keys.routerai==='string'?parsed.keys.routerai:''}});
        }
      }
    }catch{}
  },[]);
  useEffect(()=>{
    try{
      const raw=localStorage.getItem('sextant.assessment-progress.v1');
      if(raw){
        const saved=JSON.parse(raw) as Record<string,unknown>;
        if(saved.version===1){
          if(['intro','survey','dilemmas','results'].includes(String(saved.phase)))setPhase(saved.phase as Phase);
          if(saved.scores&&typeof saved.scores==='object')setScores({...initialScores,...saved.scores as Partial<Scores>});
          if(Array.isArray(saved.dilemmas))setDilemmas(saved.dilemmas as Dilemma[]);
          if(saved.answers&&typeof saved.answers==='object')setAnswers(saved.answers as Record<string,Answer>);
          if(Number.isInteger(saved.questionIndex))setQuestionIndex(Math.max(0,Math.min(7,Number(saved.questionIndex))));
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
    try{localStorage.setItem('sextant.assessment-progress.v1',JSON.stringify({version:1,phase,scores,dilemmas,answers,questionIndex,result,selectedSphere,showDeepAudit,depthAudited,auditSummaries,savedAt:new Date().toISOString()}));}catch{}
  },[progressRestored,phase,scores,dilemmas,answers,questionIndex,result,selectedSphere,showDeepAudit,depthAudited,auditSummaries]);
  function saveSettings(next:LLMClientSettings){
    setSettings(next);
    try{localStorage.setItem(SETTINGS_STORAGE_KEY,JSON.stringify(next));}catch{}
    setSettingsOpen(false);
  }
  const beginSurvey=()=>setPhase('survey');
  async function submitScores(){
    setBusy(true);setError('');
    try { const response=await fetch('/api/assessment/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scores})}); const data=await response.json(); if(!response.ok)throw new Error(data.error); setDilemmas(data.dilemmas);setAnswers({});setQuestionIndex(0);setPhase('dilemmas'); }
    catch(e){setError(e instanceof Error?e.message:'Не удалось начать проверку. Попробуйте ещё раз.');}
    finally{setBusy(false);}
  }
  function choose(option:{id:string;weight:number}) { if(!current)return;setAnswers(prev=>({...prev,[current.id]:{sphereId:current.sphereId,dilemmaId:current.id,answerId:option.id,weight:option.weight}})); }
  async function submitAnswers(){
    setBusy(true);setError('');
    try {const response=await fetch('/api/assessment/start',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({scores,answers:Object.values(answers)})});const data=await response.json();if(!response.ok)throw new Error(data.error);setResult(data);setSelectedSphere(data.results[0]?.sphereId??null);setShowDeepAudit(false);setDepthAudited([]);setAuditSummaries({});setPhase('results');}
    catch(e){setError(e instanceof Error?e.message:'Не удалось рассчитать результат. Попробуйте ещё раз.');}
    finally{setBusy(false);}
  }
  function restart(){setPhase('intro');setScores(initialScores);setResult(null);setAnswers({});setDilemmas([]);setError('');setSelectedSphere(null);setShowDeepAudit(false);setDepthAudited([]);setAuditSummaries({});}

  return <main className="app-shell">
    <header className="topbar">
      <a className="brand" href="#" onClick={e=>{e.preventDefault();restart()}}><span className="brand-mark"><Compass size={20} strokeWidth={1.8}/></span><span>SEXTANT<span className="brand-dot">.</span></span></a>
      <div className="top-center"><span className="live-dot"/> БОРТОВАЯ СИСТЕМА <span className="top-separator">/</span> АУДИТ РЕСУРСОВ</div>
      <div className="topbar-actions"><button className="llm-top-button" onClick={()=>setSettingsOpen(true)}><KeyRound size={14}/><span>LLM · {PROVIDERS[settings.provider].label}</span></button><button className="help-button" aria-label="Справка"><CircleHelp size={17}/><span>Как это работает</span></button></div>
    </header>
    <div className="page-wrap">
      <section className="hero-row">
        <div><div className="eyebrow"><span className="eyebrow-line"/> ПЕРВЫЙ СЕАНС <span className="eyebrow-dim">· 04 МИН</span></div><h1>Карта твоей <em>реальности.</em></h1><p className="hero-copy">Сначала — что ты о себе думаешь. Потом — что обнаружится под давлением выбора.</p></div>
        <div className="session-card"><span className="session-icon"><ShieldCheck size={17}/></span><div><strong>ЛИЧНЫЙ СЕАНС</strong><span>Сеанс анонимный · без профиля пользователя</span></div><span className="session-id">№ 001</span></div>
      </section>
      <div className="stepper" aria-label="Шаги оценки">
        <div className={`step ${progress>=1?'step-active':''} ${phase==='survey'?'step-current':''}`}><span className="step-number">{progress>1?<Check size={13}/>: '01'}</span><span>Экспресс-срез</span></div><span className="step-connector"/>
        <div className={`step ${progress>=2?'step-active':''} ${phase==='dilemmas'?'step-current':''}`}><span className="step-number">{phase==='results'?<Check size={13}/>: '02'}</span><span>Песочим полярности</span></div><span className="step-connector"/>
        <div className={`step ${phase==='results'?'step-active step-current':''}`}><span className="step-number">03</span><span>Сводка</span></div>
      </div>

      {phase==='intro'&&<section className="intro-layout">
        <div className="intro-main"><div className="intro-kicker"><Sparkles size={14}/> ПРОТОКОЛ ХОЛОДНОГО СТАРТА</div><h2>Не тест.<br/><em>Очная ставка</em> с собой.</h2><p className="intro-text">Двенадцать сфер — один честный срез. Мы возьмём две твои сильные стороны и две зоны напряжения, а затем проверим их выбором без правильных ответов.</p><button className="primary-button" onClick={beginSurvey}>Начать калибровку <ArrowRight size={16}/></button><div className="privacy-note"><ShieldCheck size={14}/> Без регистрации · около 4 минут · ответы идут в API скоринга</div></div>
        <div className="intro-aside"><div className="radar-art"><div className="radar-ring ring-one"/><div className="radar-ring ring-two"/><div className="radar-ring ring-three"/><div className="radar-cross horizontal"/><div className="radar-cross vertical"/><div className="radar-center"><Compass size={25}/></div><span className="radar-point point-a"/><span className="radar-point point-b"/><span className="radar-point point-c"/><span className="radar-label label-n">N</span><span className="radar-label label-e">E</span><span className="radar-label label-s">S</span><span className="radar-label label-w">W</span></div><div className="aside-foot"><span>12</span><p>СФЕР В КАРТЕ<br/><small>4 откроются после проверки</small></p><span className="aside-arrow">↗</span></div></div>
      </section>}

      {phase==='survey'&&<section className="survey-section"><div className="section-heading"><div><div className="section-kicker">ЭТАП А · ЭКСПРЕСС-СРЕЗ</div><h2>Как ощущается <em>сейчас?</em></h2><p>Оцени честно свое текущее ощущение по каждой теме.</p></div><div className="survey-count"><strong>12</strong><span>СФЕР</span></div></div><div className="scale-legend"><span>1 — почти не опора</span><span>10 — ощущаю устойчивость</span></div><div className="sphere-grid">{SPHERES.map((sphere,index)=><article className="sphere-card" key={sphere.id}><div className="sphere-card-top"><span className="sphere-index">{String(index+1).padStart(2,'0')}</span><span className="sphere-glyph">{sphere.icon}</span><span className="slider-value">{scores[sphere.id]}<small>/10</small></span></div><h3>{sphere.label}</h3><p>{sphere.description}</p><input aria-label={`Оценка: ${sphere.label}`} type="range" min="1" max="10" step="1" value={scores[sphere.id]} onChange={e=>setScores(prev=>({...prev,[sphere.id]:Number(e.target.value)}))} style={{'--range-fill':`${(scores[sphere.id]-1)/9*100}%`} as React.CSSProperties}/><div className="range-labels"><span>1</span><span>10</span></div></article>)}</div>{error&&<div className="error-message">{error}</div>}<div className="survey-footer"><button className="text-button" onClick={()=>setPhase('intro')}><ArrowLeft size={15}/> Назад</button><span className="footer-hint">Пока ничего не зафиксировано</span><button className="primary-button" disabled={busy} onClick={submitScores}>{busy?'Собираю срез…':'Выявить 4 сферы'} <ArrowRight size={16}/></button></div></section>}

      {phase==='dilemmas'&&current&&<section className="dilemma-layout"><div className="dilemma-sidebar"><div className="section-kicker">ЭТАП Б · ДОПРОС BATISKAF</div><h2>Песочим<br/><em>полярности.</em></h2><p>Не ищи красивый ответ. Выбирай тот, который первым отозвался внутри.</p><div className="dilemma-progress-label"><span>ПРОВЕРКА ГИПОТЕЗ</span><strong>{String(questionIndex+1).padStart(2,'0')} <i>/ 08</i></strong></div><div className="progress-track"><span style={{width:`${(questionIndex+1)/8*100}%`}}/></div><div className="target-list">{[...new Set(dilemmas.map(d=>d.sphereId))].map(id=><span key={id} className={`target-chip ${id===current.sphereId?'target-current':''}`}><span/>{labels[id]}</span>)}</div><div className="sidebar-note"><Waves size={17}/><span>Ответы не хорошие и не плохие. Они лишь показывают, где слова расходятся с привычным выбором.</span></div></div><div className="question-area"><div className="question-meta"><span className="question-number">ДИЛЕММА {String(questionIndex+1).padStart(2,'0')}</span><span className={`polarity-tag ${current.polarity==='strength'?'tag-strength':'tag-bottleneck'}`}>{current.polarity==='strength'?'ЗАЯВЛЕННАЯ СИЛА':'ЗАЯВЛЕННАЯ ЯМА'}</span></div><div className="question-sphere">{SPHERES.find(s=>s.id===current.sphereId)?.icon} {labels[current.sphereId]}</div><h2 className="question-title">{current.prompt}</h2><div className="answer-list">{current.options.map((option,index)=><button key={option.id} onClick={()=>choose(option)} className={`answer-option ${answers[current.id]?.answerId===option.id?'answer-selected':''}`}><span className="answer-index">{String.fromCharCode(65+index)}</span><span>{option.label}</span><span className="answer-radio">{answers[current.id]?.answerId===option.id&&<span/>}</span></button>)}</div>{error&&<div className="error-message">{error}</div>}<div className="question-footer"><button className="text-button" onClick={()=>questionIndex===0?setPhase('survey'):setQuestionIndex(questionIndex-1)}><ArrowLeft size={15}/> Назад</button><span className="autosave-label"><span/> ЗАПИСАН В СЕАНС</span>{questionIndex<7?<button className="primary-button" disabled={!answers[current.id]} onClick={()=>setQuestionIndex(questionIndex+1)}>Дальше <ArrowRight size={16}/></button>:<button className="primary-button" disabled={!answers[current.id]||busy} onClick={submitAnswers}>{busy?'Сверяю ответы…':'Собрать сводку'} <ArrowRight size={16}/></button>}</div></div></section>}

      {phase==='results'&&result&&<section className="results-layout"><div className="graph-panel"><div className="panel-head"><div><div className="section-kicker">ТВОЯ КАРТА · 12 СФЕР</div><h2>Ресурсный <em>контур.</em></h2></div><div className="active-count"><span className="live-dot"/> 04 АКТИВНЫЕ <span>/</span> 08 LOCKED</div></div><div className="graph-wrap"><LifeGraph result={result} selected={selectedSphere} onSelect={setSelectedSphere} depthAudited={depthAudited}/><div className="graph-legend"><span><i className="legend-active"/> ОТКРЫТО</span><span><i className="legend-locked"/> В ТУМАНЕ ВОЙНЫ</span><span><i className="legend-edge"/> НАПРЯЖЕНИЕ</span></div></div><div className="graph-insight"><span className="insight-icon"><Crosshair size={17}/></span><div><div className="profile-title"><strong>{activeDetail?.calibration.title ?? 'Калибровочный профиль'}</strong><span>{activeDetail?.calibration.band} / 100 · {activeDetail?.calibration.level}</span></div><p>{activeDetail?.calibration.description}</p><small className="profile-insight">{activeDetail?.insight}</small>{activeDetail&&auditSummaries[activeDetail.sphereId]&&<div className="audited-summary"><span>РЕНТГЕН ПРОЙДЕН · УРОВЕНЬ 2</span><p>{auditSummaries[activeDetail.sphereId]}</p></div>}</div><button className="icon-button" onClick={()=>setSelectedSphere(activeDetail?.sphereId??null)} aria-label="Развернуть детали"><ChevronDown size={16}/></button></div><div className="graph-bottom"><span><Activity size={13}/> ИНДЕКС КАРТЫ</span><strong>{result.overall}<small> / 10</small></strong><span className="graph-bottom-note">На основе 8 выборов</span></div></div>
      <aside className="journal-panel stage-one-journal" style={{display:showDeepAudit?'none':undefined}}><div className="journal-top"><div className="section-kicker">БОРТОВОЙ ЖУРНАЛ <span>·</span> 01</div><span className="journal-status">РАСЧЁТ ГОТОВ</span></div><h2>Очная ставка<br/><em>с эго.</em></h2><p className="journal-lead">Слайдеры показали одно. Выборы в дилеммах добавили глубины. Профиль по шкале — ориентир для размышления, не диагноз.</p><div className="summary-numbers"><div><span className="summary-label"><i className="green-dot"/> ЗАЯВЛЕННЫЕ СИЛЫ</span><strong>{result.strengths.map(id=>labels[id]).join(' · ')}</strong></div><div><span className="summary-label"><i className="red-dot"/> ТОЧКИ НАПРЯЖЕНИЯ</span><strong>{result.bottlenecks.map(id=>labels[id]).join(' · ')}</strong></div></div><div className="journal-divider"/><div className="journal-entry-head"><span className="entry-pin"><Sparkles size={14}/></span><div><strong>ЧТО ПОКАЗАЛИ ВЫБОРЫ</strong><span>МНОГОПРОХОДНЫЙ СКОРИНГ</span></div></div><div className="entry-list">{result.results.map(item=><button key={item.sphereId} onClick={()=>setSelectedSphere(item.sphereId)} className={`entry-row ${selectedSphere===item.sphereId?'entry-selected':''}`}><span className={`entry-bullet ${item.polarity==='strength'?'bullet-green':'bullet-red'}`}/><span className="entry-text"><strong>{labels[item.sphereId]}</strong><small>{item.insight}</small></span><span className="entry-score">{item.score.toFixed(1)}<small>/10</small></span></button>)}</div><div className="confidence-card"><div className="confidence-icon"><ShieldCheck size={16}/></div><p><strong>Индекс достоверности — {activeDetail?.confidence ?? 0}%</strong><span>Сходство первичной оценки и ответов. Чем выше трение, тем больше поводов присмотреться.</span></p><span className="confidence-value">{activeDetail?.confidence ?? 0}<small>%</small></span></div><button className="primary-button deep-audit-launch" onClick={()=>setShowDeepAudit(true)}><Waves size={15}/> Начать калибровку полярностей <ArrowRight size={15}/></button><div className="journal-actions"><button className="restart-button" onClick={restart}><RotateCcw size={14}/> Пройти заново</button><span>СЕАНС № 001</span></div></aside><DeepAuditPanel result={result} settings={settings} visible={showDeepAudit} onOpenSettings={()=>setSettingsOpen(true)} onBackToSummary={()=>setShowDeepAudit(false)} onAuditComplete={summaries=>{setAuditSummaries(summaries);setDepthAudited(Object.keys(summaries) as SphereId[]);}}/></section>}
      <footer className="page-footer"><span>SEXTANT <b>·</b> НАВИГАЦИЯ ПО ЖИЗНЕННЫМ РЕСУРСАМ</span><span>ПРОТОКОЛ 01 <b>·</b> {phase==='results'?'КАЛИБРОВКА ЗАВЕРШЕНА':'ОЖИДАЕТ СТАРТА'}</span></footer>
    </div>
    <LLMSettingsDialog open={settingsOpen} value={settings} onClose={()=>setSettingsOpen(false)} onSave={saveSettings}/>
  </main>;
}

function LifeGraph({result,selected,onSelect,depthAudited}:{result:{results:AssessmentResult[]};selected:SphereId|null;onSelect:(id:SphereId)=>void;depthAudited:SphereId[]}) {
  const points=useMemo(()=>SPHERES.map((sphere,index)=>{const angle=(-90+index*30)*Math.PI/180;return {sphere,x:300+Math.cos(angle)*220,y:235+Math.sin(angle)*175};}),[]);
  const active=points.filter(p=>result.results.some(r=>r.sphereId===p.sphere.id));
  const activeSet=new Set(active.map(p=>p.sphere.id));
  const colorFor=(id:SphereId)=>{const score=result.results.find(r=>r.sphereId===id)?.score??0;return score>=7.1?'#b5d87b':score>=4.5?'#eccb72':'#e28772';};
  return <svg className="life-graph" viewBox="0 0 600 470" role="img" aria-label="Граф 12 жизненных сфер, 4 открыты и 8 заблокированы">
    <defs><radialGradient id="orb"><stop stopColor="#d6ef89" stopOpacity=".12"/><stop offset="1" stopColor="#d6ef89" stopOpacity="0"/></radialGradient><filter id="glow"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    <circle cx="300" cy="235" r="195" fill="none" stroke="#d5ddce" strokeOpacity=".42" strokeDasharray="2 6"/><circle cx="300" cy="235" r="132" fill="none" stroke="#d5ddce" strokeOpacity=".36"/><circle cx="300" cy="235" r="70" fill="none" stroke="#d5ddce" strokeOpacity=".28"/><path d="M105 235H495M300 40V430" stroke="#d5ddce" strokeOpacity=".34"/>
    {active.map((point,index)=>{const next=active[(index+1)%active.length];return <g key={`edge-${point.sphere.id}`}><line x1={point.x} y1={point.y} x2={next.x} y2={next.y} className="graph-edge"/><line x1={point.x} y1={point.y} x2={next.x} y2={next.y} className="graph-edge-flow"/></g>})}
    <circle cx="300" cy="235" r="58" fill="url(#orb)"/><circle cx="300" cy="235" r="39" fill="#fffef9" stroke="#dfe3d8"/><text x="300" y="230" textAnchor="middle" className="graph-core-label">SEXTANT</text><text x="300" y="248" textAnchor="middle" className="graph-core-sub">ТЫ ЗДЕСЬ</text>
    {points.map(({sphere,x,y})=>{const isActive=activeSet.has(sphere.id);const score=result.results.find(r=>r.sphereId===sphere.id)?.score;const picked=selected===sphere.id;const isAudited=depthAudited.includes(sphere.id);return <g key={sphere.id} onClick={()=>isActive&&onSelect(sphere.id)} className={isActive?'graph-node-active':'graph-node-locked'} role={isActive?'button':undefined} tabIndex={isActive?0:undefined} onKeyDown={e=>{if(isActive&&(e.key==='Enter'||e.key===' '))onSelect(sphere.id)}}>
      {isActive&&<>{isAudited&&<circle cx={x} cy={y} r="29" fill="none" stroke="#4d7655" strokeWidth="1.6" className="depth-ring"/>}<circle cx={x} cy={y} r="31" fill={colorFor(sphere.id)} opacity=".12"/><circle cx={x} cy={y} r="23" fill="#fffef9" stroke={colorFor(sphere.id)} strokeWidth={picked?2.5:1.4} className={picked?'node-picked':''} filter={picked?'url(#glow)':undefined}/><text x={x} y={y+4} textAnchor="middle" className="graph-node-icon" fill={colorFor(sphere.id)}>{sphere.icon}</text><text x={x} y={y+42} textAnchor="middle" className="graph-label">{sphere.label}</text><text x={x} y={y+56} textAnchor="middle" className="graph-score">{score?.toFixed(1)} / 10</text>{isAudited&&<g><circle cx={x+21} cy={y-20} r="7" fill="#4d7655" stroke="#fffef9" strokeWidth="1.5"/><text x={x+21} y={y-17.5} textAnchor="middle" className="depth-badge">2</text></g>}</>}
      {!isActive&&<><circle cx={x} cy={y} r="18" fill="#e8e9e2" stroke="#d6d9cf"/><g transform={`translate(${x-5} ${y-6})`}><rect width="10" height="8" rx="2" fill="none" stroke="#a6aba1" strokeWidth="1.2"/><path d="M2.5 0V-2.5a2.5 2.5 0 0 1 5 0V0" fill="none" stroke="#a6aba1" strokeWidth="1.2"/></g><text x={x} y={y+34} textAnchor="middle" className="locked-label">LOCKED</text></>}</g>})}
  </svg>;
}
