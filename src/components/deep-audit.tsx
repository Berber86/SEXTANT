'use client';

import { FormEvent, useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, Check, CircleHelp, KeyRound, LoaderCircle, ShieldCheck, Timer, Waves } from 'lucide-react';
import { AssessmentResult, SPHERES, SphereId } from '@/lib/assessment';
import { LLMClientSettings } from '@/lib/llm-client';

type Turn={question:string;answer:string};
type AuditSummary={strengthSphere:SphereId;weakSphere:SphereId;strengthSummary:string;frictionQuote:string};
type ScoutAction={action:string;durationSeconds:number;fallbackUsed:boolean;persisted:boolean};
type CheckOutcome='done'|'skipped';
type AuditResult={strengths:SphereId[];bottlenecks:SphereId[];results:AssessmentResult[];overall:number;completedAt?:string;userId?:string};
type RetryRequest={kind:'question';questionIndex:number;history:Turn[]}|{kind:'finalize';history:Turn[]};
const sphereLabels:Record<SphereId,string>=Object.fromEntries(SPHERES.map(item=>[item.id,item.label])) as Record<SphereId,string>;

async function apiPost(url:string,body:unknown){
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||'Запрос не прошёл. Попробуй ещё раз.');
  return data;
}

export function DeepAuditPanel({result,settings,visible,onOpenSettings,onBackToSummary,onAuditComplete}:{result:AuditResult;settings:LLMClientSettings;visible:boolean;onOpenSettings:()=>void;onBackToSummary:()=>void;onAuditComplete:(summaries:Partial<Record<SphereId,string>>)=>void}){
  const strengthId=result.strengths[result.strengths.length-1];
  const weakId=result.bottlenecks[0];
  const strength=result.results.find(item=>item.sphereId===strengthId)!;
  const weak=result.results.find(item=>item.sphereId===weakId)!;
  const [mode,setMode]=useState<'idle'|'dialogue'|'summary'|'scout'|'checkin'|'complete'>('idle');
  const [turns,setTurns]=useState<Turn[]>([]);
  const [question,setQuestion]=useState('');
  const [answer,setAnswer]=useState('');
  const [summary,setSummary]=useState<AuditSummary|null>(null);
  const [action,setAction]=useState<ScoutAction|null>(null);
  const [outcome,setOutcome]=useState<CheckOutcome|null>(null);
  const [reflection,setReflection]=useState('');
  const [reply,setReply]=useState('');
  const [storedInDatabase,setStoredInDatabase]=useState(false);
  const [storedLocally,setStoredLocally]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [retryRequest,setRetryRequest]=useState<RetryRequest|null>(null);

  const providerPayload={provider:settings.provider,model:settings.model,apiKey:settings.keys[settings.provider]};
  async function requestQuestion(questionIndex:number,history:Turn[]){
    setBusy(true);setError('');setRetryRequest(null);
    try{
      const data=await apiPost('/api/deep-audit/turn',{...providerPayload,questionIndex,history,strongSphere:strengthId,weakSphere:weakId,strongScore:strength.score,weakScore:weak.score,strongProfile:strength.calibration.title,weakProfile:weak.calibration.title});
      setQuestion(data.question);setMode('dialogue');
    }catch(e){setError(e instanceof Error?e.message:'Не удалось получить вопрос.');setRetryRequest({kind:'question',questionIndex,history});}
    finally{setBusy(false);}
  }
  async function begin(){
    setTurns([]);setSummary(null);setAction(null);setError('');setAnswer('');setMode('dialogue');
    await requestQuestion(0,[]);
  }
  async function finalize(history:Turn[]){
    setBusy(true);setError('');setRetryRequest(null);
    try{
      const data=await apiPost('/api/deep-audit/finalize',{...providerPayload,history,strongSphere:strengthId,weakSphere:weakId,strongScore:strength.score,weakScore:weak.score});
      setSummary(data);setMode('summary');
    }catch(e){setError(e instanceof Error?e.message:'Не удалось собрать итог.');setRetryRequest({kind:'finalize',history});}
    finally{setBusy(false);}
  }
  async function submitAnswer(event:FormEvent){
    event.preventDefault();
    if(!question||!answer.trim()||busy)return;
    const history=[...turns,{question,answer:answer.trim()}];
    setTurns(history);setQuestion('');setAnswer('');
    if(history.length===10){await finalize(history);return;}
    await requestQuestion(history.length,history);
  }
  async function retry(){
    if(!retryRequest)return;
    if(retryRequest.kind==='question')await requestQuestion(retryRequest.questionIndex,retryRequest.history);
    else await finalize(retryRequest.history);
  }
  async function confirmSummary(){
    if(!summary||busy)return;
    setBusy(true);setError('');
    try{
      const data=await apiPost('/api/deep-audit/scout',{...providerPayload,history:turns,strongSphere:strengthId,weakSphere:weakId,strongScore:strength.score,weakScore:weak.score,strongSummary:summary.strengthSummary,frictionQuote:summary.frictionQuote,userId:result.userId});
      setAction(data);setMode('scout');setStoredInDatabase(Boolean(data.persisted));
      const profile={...summary,microAction:data.action,durationSeconds:data.durationSeconds,history:turns,createdAt:new Date().toISOString()};
      let localSaved=false;try{localStorage.setItem(`sextant.deep-audit.${result.completedAt??'session'}`,JSON.stringify(profile));localSaved=true;}catch{}setStoredLocally(localSaved);
      onAuditComplete({[strengthId]:`Опора: «${summary.strengthSummary}»`,[weakId]:`Трение: «${summary.frictionQuote}»`});
    }catch(e){setError(e instanceof Error?e.message:'Не удалось запустить разведку боем.');}
    finally{setBusy(false);}
  }
  async function submitCheckIn(event:FormEvent){
    event.preventDefault();
    if(!outcome||!reflection.trim()||!action||busy)return;
    setBusy(true);setError('');
    try{
      const data=await apiPost('/api/deep-audit/checkin',{userId:result.userId,outcome,note:reflection.trim(),action:action.action,durationSeconds:action.durationSeconds});
      setReply(data.reply);setMode('complete');setStoredInDatabase(previous=>previous||Boolean(data.persisted));
      let localSaved=false;try{localStorage.setItem(`sextant.scout-checkin.${result.completedAt??'session'}`,JSON.stringify({outcome,note:reflection.trim(),action:action.action,durationSeconds:action.durationSeconds,createdAt:new Date().toISOString()}));localSaved=true;}catch{}setStoredLocally(previous=>previous||localSaved);
    }catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить чек-ин.');}
    finally{setBusy(false);}
  }

  return <aside className={`journal-panel audit-panel ${visible?'':'audit-panel-hidden'}`}>
    <div className="journal-top"><button className="audit-back-link" onClick={onBackToSummary}><ArrowLeft size={13}/> СВОДКА</button><button className="audit-settings" onClick={onOpenSettings}><KeyRound size={13}/><span>{settings.provider==='openai'?'OPENAI':'ANTHROPIC'} · {settings.model}</span></button></div>
    <div className="section-kicker audit-panel-kicker">ВТОРОЙ ПИЛОТ <span>·</span> ГЛУБОКИЙ АУДИТ</div>
    {mode==='idle'&&<div className="audit-idle"><div className="audit-hero-icon"><Waves size={20}/></div><div className="section-kicker">СТАДИЯ 1.5 · 10 ВОПРОСОВ</div><h2>Полярности<br/><em>без ярлыков.</em></h2><p>Сначала проверим твою фору в «{sphereLabels[strengthId]}», затем найдём точку трения в «{sphereLabels[weakId]}». Никаких диагнозов — только конкретные факты и твои слова.</p><div className="audit-polarity-pair"><div><span>ТОП-1 СИЛЬНАЯ</span><strong>{sphereLabels[strengthId]}</strong></div><ArrowRight size={15}/><div><span>ТОП-1 СЛАБАЯ</span><strong>{sphereLabels[weakId]}</strong></div></div><button className="primary-button audit-main-button" onClick={begin} disabled={busy}>{busy?<><LoaderCircle className="spin" size={15}/> Подключаюсь…</>:'Начать калибровку полярностей'} {!busy&&<ArrowRight size={15}/>}</button><div className="audit-note"><ShieldCheck size={14}/> 5 вопросов на каждую сферу · можно остановиться в любой момент</div>{error&&<ErrorNote message={error} retry={retryRequest?retry:undefined} busy={busy}/>}</div>}

    {mode==='dialogue'&&<div className="audit-dialogue"><div className="audit-chat-head"><div><div className="section-kicker">СЕАНС КАЛИБРОВКИ</div><strong>{turns.length<5?sphereLabels[strengthId]:sphereLabels[weakId]}</strong></div><span className="audit-turn-count">{String(Math.min(turns.length+(question?1:0),10)).padStart(2,'0')} <i>/ 10</i></span></div><div className="audit-progress-track"><span style={{width:`${Math.max(4,(turns.length+(question?1:0))*10)}%`}}/></div><div className="audit-stage-caption"><span className={turns.length<5?'caption-active':''}>01 · ИЩЕМ ФОРУ</span><span className={turns.length>=5?'caption-active':''}>02 · ИЩЕМ ТРЕНИЕ</span></div><div className="audit-transcript" aria-live="polite">{turns.map((turn,index)=><div className="audit-turn" key={`${index}-${turn.question}`}><div className="pilot-message"><span className="message-avatar"><Activity size={13}/></span><p>{turn.question}</p></div><div className="user-message"><span className="user-message-label">ТЫ</span><p>{turn.answer}</p></div></div>)}{question&&<div className="pilot-message current-question"><span className="message-avatar"><Activity size={13}/></span><p>{question}</p></div>}{busy&&!question&&<div className="thinking-row"><LoaderCircle className="spin" size={15}/> Второй пилот формулирует вопрос…</div>}{error&&<ErrorNote message={error} retry={retryRequest?retry:undefined} busy={busy}/>}</div>{question&&<form className="audit-answer-form" onSubmit={submitAnswer}><textarea value={answer} onChange={event=>setAnswer(event.target.value.slice(0,800))} maxLength={800} placeholder="Ответь своими словами — можно коротко…" rows={3} autoFocus/><div className="audit-answer-controls"><span>{answer.length}/800</span><button className="primary-button" disabled={!answer.trim()||busy}>Ответить <ArrowRight size={14}/></button></div></form>}</div>}

    {mode==='summary'&&summary&&<div className="audit-summary-view"><div className="section-kicker">СУХАЯ ФИКСАЦИЯ · ТВОИМИ СЛОВАМИ</div><h2>Зафиксировали.<br/><em>Без объяснений.</em></h2><div className="quote-card quote-support"><span>ОПОРА · {sphereLabels[strengthId].toUpperCase()}</span><p>«{summary.strengthSummary}»</p></div><div className="quote-card quote-friction"><span>ТОЧКА ТРЕНИЯ · {sphereLabels[weakId].toUpperCase()}</span><p>«{summary.frictionQuote}»</p></div><p className="dry-note">Причин пока не знаем. Ярлыков не вешаем. Берём это как точку отсчёта.</p>{error&&<ErrorNote message={error}/>}<button className="primary-button audit-main-button" onClick={confirmSummary} disabled={busy}>{busy?<><LoaderCircle className="spin" size={15}/> Готовлю микро-шаг…</>:'Подтвердить'} {!busy&&<Check size={15}/>}</button><button className="text-button audit-back" onClick={()=>{setMode('dialogue');setError('')}}><ArrowLeft size={14}/> Вернуться к диалогу</button></div>}

    {mode==='scout'&&action&&<div className="scout-view"><div className="section-kicker">ФОКУС · РАЗВЕДКА БОЕМ</div><div className="scout-timer"><Timer size={18}/><span>{action.durationSeconds}</span><small>СЕКУНД</small></div><h2>Один маленький<br/><em>контакт с реальностью.</em></h2><div className="scout-action-card"><span>ТОЧКА ТЕСТА · {sphereLabels[weakId].toUpperCase()}</span><p>{action.action}</p></div><p className="scout-subcopy">Не исправляем сферу. Только проверяем, что происходит при коротком действии.</p><div className="scout-actions"><button className="scout-done" onClick={()=>{setOutcome('done');setMode('checkin')}}><Check size={15}/> Сделал · {action.durationSeconds} сек</button><button className="scout-skipped" onClick={()=>{setOutcome('skipped');setMode('checkin')}}>Слился / не сделал</button></div>{action.fallbackUsed&&<div className="audit-note"><CircleHelp size={13}/> Использован безопасный резервный вариант действия.</div>}</div>}

    {mode==='checkin'&&action&&<form className="checkin-view" onSubmit={submitCheckIn}><div className="section-kicker">ВЕЧЕРНИЙ ЧЕКИН · {outcome==='done'?'СДЕЛАНО':'НЕ СДЕЛАНО'}</div><h2>Что произошло<br/><em>за эти секунды?</em></h2><p className="checkin-prompt">Один факт, без самооценки. До 140 символов.</p><textarea className="checkin-textarea" value={reflection} onChange={event=>setReflection(event.target.value.slice(0,140))} maxLength={140} rows={4} placeholder="Например: открыл, посмотрел, заметил…" autoFocus/><div className="checkin-controls"><span>{reflection.length}/140</span><button className="primary-button" disabled={!reflection.trim()||busy}>{busy?'Записываю…':'Сохранить факт'} <ArrowRight size={14}/></button></div>{error&&<ErrorNote message={error}/>}<button type="button" className="text-button audit-back" onClick={()=>setMode('scout')}><ArrowLeft size={14}/> Вернуться к действию</button></form>}

    {mode==='complete'&&<div className="audit-complete"><div className="complete-stamp"><Check size={21}/></div><div className="section-kicker">ЧЕКИН ЗАВЕРШЁН</div><h2>Зафиксировал.</h2><p>{reply}</p><div className="checkin-recap"><span>{outcome==='done'?`СДЕЛАЛ · ${action?.durationSeconds} СЕК`:'НЕ СДЕЛАЛ'}</span><p>«{reflection}»</p></div><p className="audit-note"><ShieldCheck size={14}/>{storedInDatabase?'Журнал записан в PostgreSQL. ':storedLocally?'Лог хранится в localStorage этого браузера. ':'Локальное сохранение недоступно. '}Эти два узла отмечены как «Рентген пройден».</p></div>}
  </aside>;
}

function ErrorNote({message,retry,busy=false}:{message:string;retry?:()=>void;busy?:boolean}){
  return <div className="audit-error"><span>{message}</span>{retry&&<button onClick={retry} disabled={busy}>Повторить</button>}</div>;
}
