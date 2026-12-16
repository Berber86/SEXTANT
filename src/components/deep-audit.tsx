'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, Check, CircleHelp, KeyRound, LoaderCircle, ShieldCheck, Timer, Waves } from 'lucide-react';
import { AssessmentResult, SPHERES, SphereId } from '@/lib/assessment';
import { LLMClientSettings } from '@/lib/llm-client';

type Turn={question:string;answer:string};
type AuditSummary={strengthSphere:SphereId;weakSphere:SphereId;strengthSummary:string;frictionQuote:string;reflection?:string};
type ScoutAction={action:string;durationSeconds:number;fallbackUsed:boolean;persisted:boolean};
type CheckOutcome='done'|'skipped';
type AuditResult={strengths:SphereId[];bottlenecks:SphereId[];results:AssessmentResult[];overall:number;completedAt?:string;userId?:string};
type RetryRequest={kind:'question';sessionStep:1|2|3;history:Turn[]};
const sphereLabels:Record<SphereId,string>=Object.fromEntries(SPHERES.map(item=>[item.id,item.label])) as Record<SphereId,string>;

class ApiRequestError extends Error{
  constructor(message:string,readonly diagnostics:string[]=[]){super(message);this.name='ApiRequestError';}
}
async function apiPost(url:string,body:unknown){
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const raw=await response.text();
  let data:Record<string,unknown>={};
  try{data=JSON.parse(raw) as Record<string,unknown>;}catch{}
  if(!response.ok){
    const diagnostics=Array.isArray(data.diagnostics)?data.diagnostics.filter((line):line is string=>typeof line==='string'):[];
    if(!diagnostics.length)diagnostics.push(`HTTP API: ${response.status}`,`Маршрут: ${url}`,...(raw? [`Ответ API: ${raw.slice(0,500)}`]:[]));
    throw new ApiRequestError(typeof data.error==='string'?data.error:'Запрос не прошёл. Попробуй ещё раз.',diagnostics);
  }
  return data as any;
}

export function DeepAuditPanel({result,settings,visible,onOpenSettings,onBackToSummary,onAuditComplete}:{result:AuditResult;settings:LLMClientSettings;visible:boolean;onOpenSettings:()=>void;onBackToSummary:()=>void;onAuditComplete:(summaries:Partial<Record<SphereId,string>>)=>void}){
  const strengthId=result.strengths[0];
  const weakId=result.bottlenecks[0];
  const strength=result.results.find(item=>item.sphereId===strengthId)!;
  const weak=result.results.find(item=>item.sphereId===weakId)!;
  const [mode,setMode]=useState<'idle'|'dialogue'|'summary'|'scout'|'checkin'|'complete'>('idle');
  const [turns,setTurns]=useState<Turn[]>([]);
  const [question,setQuestion]=useState('');
  const [assistantNote,setAssistantNote]=useState('');
  const [sessionStep,setSessionStep]=useState<1|2|3|4>(1);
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
  const [errorDetails,setErrorDetails]=useState<string[]>([]);
  const [retryRequest,setRetryRequest]=useState<RetryRequest|null>(null);
  const [progressLoaded,setProgressLoaded]=useState(false);
  const progressKey=useMemo(()=>`sextant.deep-audit-progress.${result.completedAt??'session'}`,[result.completedAt]);
  function clearError(){setError('');setErrorDetails([]);}
  function showError(error:unknown,fallback:string){
    setError(error instanceof Error?error.message:fallback);
    setErrorDetails(error instanceof ApiRequestError?error.diagnostics:[]);
  }
  useEffect(()=>{
    setProgressLoaded(false);
    try{
      const raw=localStorage.getItem(progressKey);
      if(raw){
        const saved=JSON.parse(raw) as Record<string,unknown>;
        if(saved.version===1&&saved.strengthId===strengthId&&saved.weakId===weakId){
          if(['idle','dialogue','summary','scout','checkin','complete'].includes(String(saved.mode)))setMode(saved.mode as typeof mode);
          if(Array.isArray(saved.turns))setTurns(saved.turns.slice(0,3) as Turn[]);
          if(saved.sessionStep===1||saved.sessionStep===2||saved.sessionStep===3||saved.sessionStep===4)setSessionStep(saved.sessionStep);
          if(typeof saved.question==='string')setQuestion(saved.question);
          if(typeof saved.assistantNote==='string')setAssistantNote(saved.assistantNote);
          if(typeof saved.answer==='string')setAnswer(saved.answer.slice(0,800));
          if(saved.summary&&typeof saved.summary==='object')setSummary(saved.summary as AuditSummary);
          if(saved.action&&typeof saved.action==='object')setAction(saved.action as ScoutAction);
          if(saved.outcome==='done'||saved.outcome==='skipped')setOutcome(saved.outcome);
          if(typeof saved.reflection==='string')setReflection(saved.reflection.slice(0,140));
          if(typeof saved.reply==='string')setReply(saved.reply);
          if(![1,2,3,4].includes(Number(saved.sessionStep))&&Array.isArray(saved.turns)){
            const legacy=saved.turns as Turn[];
            const strongText=legacy.slice(0,5).map(turn=>turn.answer).filter(Boolean).join(' · ').slice(0,800);
            const weakAnswers=legacy.slice(5).map(turn=>turn.answer).filter(Boolean);
            const support:Turn[] = strongText?[{question:`В теме ${sphereLabels[strengthId]} у тебя высокий балл. Что позволяет тебе держать эту планку без внешнего пинка и одобрения?`,answer:strongText}]:[];
            const weak:Turn[] = weakAnswers.length?[{question:`Теперь смотрим на ${sphereLabels[weakId]}. Если завтра эта тема наладится на 100%, какую важную часть твоей текущей свободы, покоя или привычек это начнёт отжирать?`,answer:weakAnswers[0].slice(0,800)}]:[];
            const calibration:Turn[] = weakAnswers.length>1?[{question:`То есть сейчас в теме ${sphereLabels[weakId]} для тебя — это не столько проблема, сколько плата за «${weakAnswers[0].replace(/\s+/g,' ').slice(0,100)}»?`,answer:weakAnswers[1].slice(0,800)}]:[];
            const migrated=[...support,...weak,...calibration];
            setRetryRequest(null);setAssistantNote(strongText?`Понял: твоя опора — это «${strongText.slice(0,160)}».`:'');
            if(saved.mode==='dialogue'){
              if(weakAnswers.length>1){setTurns(migrated);setQuestion('');setSessionStep(4);setSummary({strengthSphere:strengthId,weakSphere:weakId,strengthSummary:strongText.slice(0,240),frictionQuote:weakAnswers[0].slice(0,300)});setMode('summary');setError('');}
              else if(weakAnswers.length){setTurns([...support,...weak]);setSessionStep(3);setQuestion(`То есть сейчас в теме ${sphereLabels[weakId]} для тебя — это не столько проблема, сколько плата за «${weakAnswers[0].replace(/\s+/g,' ').slice(0,100)}»?`);setMode('dialogue');setError('');}
              else if(strongText){setTurns(support);setSessionStep(2);setQuestion(`Теперь смотрим на ${sphereLabels[weakId]}. Если завтра эта тема наладится на 100%, какую важную часть твоей текущей свободы, покоя или привычек это начнёт отжирать?`);setMode('dialogue');setError('');}
              else{setTurns([]);setSessionStep(1);setQuestion(`В теме ${sphereLabels[strengthId]} у тебя высокий балл. Что позволяет тебе держать эту планку без внешнего пинка и одобрения?`);setMode('dialogue');setError('');}
            }else{
              setTurns(migrated.length?migrated:support);setQuestion('');
            }
          }
          setStoredInDatabase(Boolean(saved.storedInDatabase));setStoredLocally(Boolean(saved.storedLocally));
          if(saved.retryRequest&&typeof saved.retryRequest==='object'){
            const retry=saved.retryRequest as Record<string,unknown>;
            if(retry.kind==='question'&&(retry.sessionStep===1||retry.sessionStep===2||retry.sessionStep===3)&&Array.isArray(retry.history)){
              setRetryRequest(retry as unknown as RetryRequest);
              setError('Запрос прервался при перезагрузке. Прогресс сохранён — нажми «Повторить».');
            }
          }
          if(typeof saved.error==='string'&&!saved.retryRequest&&[1,2,3,4].includes(Number(saved.sessionStep)))setError(saved.error);
          if(Array.isArray(saved.errorDetails))setErrorDetails(saved.errorDetails.filter((line):line is string=>typeof line==='string').slice(0,12));
        }
      }
    }catch{}
    setProgressLoaded(true);
  },[progressKey,strengthId,weakId]);
  useEffect(()=>{
    if(!progressLoaded)return;
    try{localStorage.setItem(progressKey,JSON.stringify({version:1,strengthId,weakId,mode,turns,question,assistantNote,answer,summary,action,outcome,reflection,reply,sessionStep,storedInDatabase,storedLocally,retryRequest,error,errorDetails,savedAt:new Date().toISOString()}));}catch{}
  },[progressLoaded,progressKey,strengthId,weakId,mode,turns,question,assistantNote,answer,summary,sessionStep,action,outcome,reflection,reply,storedInDatabase,storedLocally,retryRequest,error,errorDetails]);

  const providerPayload={provider:settings.provider,model:settings.model,apiKey:settings.keys[settings.provider]};
  async function requestQuestion(step:1|2|3,history:Turn[]){
    setBusy(true);clearError();setSessionStep(step);setRetryRequest({kind:'question',sessionStep:step,history});
    try{
      const data=await apiPost('/api/deep-audit/turn',{...providerPayload,sessionStep:`Step ${step}`,history,strongSphere:strengthId,weakSphere:weakId,strongScore:strength.score,weakScore:weak.score});
      setQuestion(data.question);if(typeof data.mirror==='string')setAssistantNote(data.mirror);setMode('dialogue');setRetryRequest(null);
    }catch(e){showError(e,'Не удалось продолжить диалог.');setRetryRequest({kind:'question',sessionStep:step,history});}
    finally{setBusy(false);}
  }
  async function begin(){
    setTurns([]);setSummary(null);setAction(null);setAssistantNote('');setSessionStep(1);clearError();setAnswer('');setMode('dialogue');
    await requestQuestion(1,[]);
  }
  function makeSummary(history:Turn[]):AuditSummary{
    return {strengthSphere:strengthId,weakSphere:weakId,strengthSummary:history[0].answer.trim().slice(0,240),frictionQuote:history[1].answer.trim().slice(0,300)};
  }
  async function submitAnswer(event:FormEvent){
    event.preventDefault();
    if(!question||!answer.trim()||busy)return;
    const history=[...turns,{question,answer:answer.trim()}];
    setTurns(history);setQuestion('');setAnswer('');
    if(history.length===3){
      setSessionStep(4);setSummary(makeSummary(history));setMode('summary');setRetryRequest(null);clearError();return;
    }
    const nextStep=(history.length+1) as 2|3;
    await requestQuestion(nextStep,history);
  }
  async function retry(){
    if(!retryRequest)return;
    await requestQuestion(retryRequest.sessionStep,retryRequest.history);
  }

  async function confirmSummary(){
    if(!summary||busy)return;
    setBusy(true);clearError();
    try{
      const finalized=await apiPost('/api/deep-audit/finalize',{sessionStep:'Step 4',history:turns,strongSphere:strengthId,weakSphere:weakId});
      const data=await apiPost('/api/deep-audit/scout',{...providerPayload,sessionStep:'Step 4',history:turns,strongSphere:strengthId,weakSphere:weakId,strongScore:strength.score,weakScore:weak.score,strongSummary:finalized.strengthSummary,frictionQuote:finalized.frictionQuote,userId:result.userId});
      setSummary(finalized);
      setAction(data);setMode('scout');setStoredInDatabase(Boolean(data.persisted));
      const profile={...summary,microAction:data.action,durationSeconds:data.durationSeconds,history:turns,createdAt:new Date().toISOString()};
      let localSaved=false;try{localStorage.setItem(`sextant.deep-audit.${result.completedAt??'session'}`,JSON.stringify(profile));localSaved=true;}catch{}setStoredLocally(localSaved);
      onAuditComplete({[strengthId]:`Опора: «${summary.strengthSummary}»`,[weakId]:`Граница: «${summary.frictionQuote}»`});
    }catch(e){showError(e,'Не удалось запустить разведку боем.');}
    finally{setBusy(false);}
  }
  async function submitCheckIn(event:FormEvent){
    event.preventDefault();
    if(!outcome||!reflection.trim()||!action||busy)return;
    setBusy(true);clearError();
    try{
      const data=await apiPost('/api/deep-audit/checkin',{userId:result.userId,outcome,note:reflection.trim(),action:action.action,durationSeconds:action.durationSeconds});
      setReply(data.reply);setMode('complete');setStoredInDatabase(previous=>previous||Boolean(data.persisted));
      let localSaved=false;try{localStorage.setItem(`sextant.scout-checkin.${result.completedAt??'session'}`,JSON.stringify({outcome,note:reflection.trim(),action:action.action,durationSeconds:action.durationSeconds,createdAt:new Date().toISOString()}));localSaved=true;}catch{}setStoredLocally(previous=>previous||localSaved);
    }catch(e){showError(e,'Не удалось сохранить чек-ин.');}
    finally{setBusy(false);}
  }

  return <aside className={`journal-panel audit-panel ${visible?'':'audit-panel-hidden'}`}>
    <div className="journal-top"><button className="audit-back-link" onClick={onBackToSummary}><ArrowLeft size={13}/> СВОДКА</button><button className="audit-settings" onClick={onOpenSettings}><KeyRound size={13}/><span>{settings.provider.toUpperCase()} · {settings.model}</span></button></div>
    <div className="section-kicker audit-panel-kicker">ВТОРОЙ ПИЛОТ <span>·</span> ГЛУБОКИЙ АУДИТ</div><div className="audit-progress-saved">{progressLoaded?'Черновик сохраняется автоматически · этот браузер':'Восстанавливаю сохранённый прогресс…'}</div>
    {mode==='idle'&&<div className="audit-idle"><div className="audit-hero-icon"><Waves size={20}/></div><div className="section-kicker">СТАДИЯ 1.5 · 4 ШАГА</div><h2>Полярности<br/><em>без ярлыков.</em></h2><p>Сначала проверим твою фору в «{sphereLabels[strengthId]}», затем найдём точку трения в «{sphereLabels[weakId]}». Никаких диагнозов — только конкретные факты и твои слова.</p><div className="audit-polarity-pair"><div><span>ТОП-1 СИЛЬНАЯ</span><strong>{sphereLabels[strengthId]}</strong></div><ArrowRight size={15}/><div><span>ТОП-1 СЛАБАЯ</span><strong>{sphereLabels[weakId]}</strong></div></div><button className="primary-button audit-main-button" onClick={begin} disabled={busy}>{busy?<><LoaderCircle className="spin" size={15}/> Подключаюсь…</>:'Начать калибровку полярностей'} {!busy&&<ArrowRight size={15}/>}</button><div className="audit-note"><ShieldCheck size={14}/> 3 ответа · можно остановиться в любой момент</div>{error&&<ErrorNote message={error} diagnostics={errorDetails} retry={retryRequest?retry:undefined} busy={busy}/>}</div>}

    {mode==='dialogue'&&<div className="audit-dialogue"><div className="audit-chat-head"><div><div className="section-kicker">СЕАНС КАЛИБРОВКИ</div><strong>{sessionStep===1?sphereLabels[strengthId]:sphereLabels[weakId]}</strong></div><span className="audit-turn-count">ШАГ {sessionStep} <i>/ 4</i></span></div><div className="audit-progress-track"><span style={{width:`${sessionStep*25}%`}}/></div><div className="audit-stage-caption"><span className={sessionStep===1?'caption-active':''}>01 · ОПОРА</span><span className={sessionStep>=2?'caption-active':''}>02–03 · ГРАНИЦА</span></div><div className="audit-transcript" aria-live="polite">{turns.map((turn,index)=><div className="audit-turn" key={`${index}-${turn.question}`}><div className="pilot-message"><span className="message-avatar"><Activity size={13}/></span><p>{turn.question}</p></div><div className="user-message"><span className="user-message-label">ТЫ</span><p>{turn.answer}</p></div>{index===0&&assistantNote&&<div className="pilot-message"><span className="message-avatar"><Activity size={13}/></span><p>{assistantNote}</p></div>}</div>)}{question&&<div className="pilot-message current-question"><span className="message-avatar"><Activity size={13}/></span><p>{question}</p></div>}{busy&&!question&&<div className="thinking-row"><LoaderCircle className="spin" size={15}/> Второй пилот формулирует вопрос…</div>}{error&&<ErrorNote message={error} diagnostics={errorDetails} retry={retryRequest?retry:undefined} busy={busy}/>}</div>{question&&<form className="audit-answer-form" onSubmit={submitAnswer}><textarea value={answer} onChange={event=>setAnswer(event.target.value.slice(0,800))} maxLength={800} placeholder="Ответь своими словами — можно коротко…" rows={3} autoFocus/><div className="audit-answer-controls"><span>{answer.length}/800</span><button className="primary-button" disabled={!answer.trim()||busy}>Ответить <ArrowRight size={14}/></button></div></form>}</div>}

    {mode==='summary'&&summary&&<div className="audit-summary-view"><div className="section-kicker">ШАГ 4 · ИТОГОВАЯ КАРТОЧКА</div><h2>Зафиксировали.<br/><em>Без объяснений.</em></h2><div className="quote-card quote-support"><span>ТВОЯ ОПОРА · {sphereLabels[strengthId].toUpperCase()}</span><p>«{summary.strengthSummary}»</p></div><div className="quote-card quote-friction"><span>ТВОЯ ГРАНИЦА · {sphereLabels[weakId].toUpperCase()}</span><p>«{summary.frictionQuote}»</p></div>{summary.reflection&&<div className="quote-card"><span>ШАГ 3 · ЗЕРКАЛО</span><p>«{summary.reflection}»</p></div>}<p className="dry-note">Причин пока не знаем. Ярлыков не вешаем. Берём это как точку отсчёта.</p>{error&&<ErrorNote message={error} diagnostics={errorDetails}/>}<button className="primary-button audit-main-button" onClick={confirmSummary} disabled={busy}>{busy?<><LoaderCircle className="spin" size={15}/> Готовлю тест…</>:'Зафиксировать и получить 15-секундный тест'} {!busy&&<Check size={15}/>}</button></div>}

    {mode==='scout'&&action&&<div className="scout-view"><div className="section-kicker">15-СЕКУНДНЫЙ ТЕСТ</div><div className="scout-timer"><Timer size={18}/><span>{action.durationSeconds}</span><small>СЕКУНД</small></div><h2>Один короткий<br/><em>шаг.</em></h2><div className="scout-action-card"><span>ТОЧКА ТЕСТА · {sphereLabels[weakId].toUpperCase()}</span><p>{action.action}</p></div><p className="scout-subcopy">Это короткая проверка, а не задача что-либо исправить.</p><div className="scout-actions"><button className="scout-done" onClick={()=>{setOutcome('done');setMode('checkin')}}><Check size={15}/> Сделал · {action.durationSeconds} сек</button><button className="scout-skipped" onClick={()=>{setOutcome('skipped');setMode('checkin')}}>Не сделал</button></div>{action.fallbackUsed&&<div className="audit-note"><CircleHelp size={13}/> Использован безопасный резервный вариант действия.</div>}</div>}

    {mode==='checkin'&&action&&<form className="checkin-view" onSubmit={submitCheckIn}><div className="section-kicker">ВЕЧЕРНИЙ ЧЕКИН · {outcome==='done'?'СДЕЛАНО':'НЕ СДЕЛАНО'}</div><h2>Что произошло<br/><em>за эти секунды?</em></h2><p className="checkin-prompt">Один факт, без самооценки. До 140 символов.</p><textarea className="checkin-textarea" value={reflection} onChange={event=>setReflection(event.target.value.slice(0,140))} maxLength={140} rows={4} placeholder="Например: открыл, посмотрел, заметил…" autoFocus/><div className="checkin-controls"><span>{reflection.length}/140</span><button className="primary-button" disabled={!reflection.trim()||busy}>{busy?'Записываю…':'Сохранить факт'} <ArrowRight size={14}/></button></div>{error&&<ErrorNote message={error} diagnostics={errorDetails}/>}<button type="button" className="text-button audit-back" onClick={()=>setMode('scout')}><ArrowLeft size={14}/> Вернуться к действию</button></form>}

    {mode==='complete'&&<div className="audit-complete"><div className="complete-stamp"><Check size={21}/></div><div className="section-kicker">ЗАМЕТКА СОХРАНЕНА</div><h2>Готово.</h2><p>{reply}</p><div className="checkin-recap"><span>{outcome==='done'?`СДЕЛАЛ · ${action?.durationSeconds} СЕК`:'НЕ СДЕЛАЛ'}</span><p>«{reflection}»</p></div><p className="audit-note"><ShieldCheck size={14}/>{storedInDatabase?'Журнал записан в PostgreSQL. ':storedLocally?'Лог хранится в localStorage этого браузера. ':'Локальное сохранение недоступно. '}Проверка выбранных сфер завершена.</p></div>}
  </aside>;
}

function ErrorNote({message,diagnostics=[],retry,busy=false}:{message:string;diagnostics?:string[];retry?:()=>void;busy?:boolean}){
  return <div className="audit-error"><div className="audit-error-copy"><span>{message}</span>{diagnostics.length>0&&<details><summary>Подробности запроса</summary><pre>{diagnostics.join('\n')}</pre></details>}</div>{retry&&<button onClick={retry} disabled={busy}>Повторить</button>}</div>;
}
