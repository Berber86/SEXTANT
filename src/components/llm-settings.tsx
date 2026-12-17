'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, KeyRound, Save, X } from 'lucide-react';
import { LLMClientSettings, MODEL_SUGGESTIONS, PROVIDERS } from '@/lib/llm-client';

export function LLMSettingsDialog({open,value,onClose,onSave}:{open:boolean;value:LLMClientSettings;onClose:()=>void;onSave:(next:LLMClientSettings)=>void}){
  const [draft,setDraft]=useState(value);
  useEffect(()=>{if(open)setDraft(value);},[open,value]);
  if(!open)return null;
  const changeProvider=(provider:LLMClientSettings['provider'])=>setDraft(current=>({...current,provider,model:MODEL_SUGGESTIONS[provider][0]}));
  return <div className="modal-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)onClose()}}>
    <section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-heading">
      <div className="settings-dialog-head"><div className="settings-dialog-icon"><KeyRound size={18}/></div><div><div className="section-kicker">ПОДКЛЮЧЕНИЕ МОДЕЛИ</div><h2 id="settings-heading">Настройки LLM</h2></div><button className="icon-button" onClick={onClose} aria-label="Закрыть"><X size={18}/></button></div>
      <p className="settings-intro">Провайдер и модель используются для необязательных квестов. При создании плана модели передаются исходные оценки, выбранные признаки-контекст и введённые сведения по целевым сферам.</p>
      <label className="settings-label">ПРОВАЙДЕР · КАТАЛОГ CAD</label><div className="provider-switch">{(['hydra','openrouter','routerai'] as const).map(provider=><button key={provider} className={draft.provider===provider?'provider-option provider-selected':''} onClick={()=>changeProvider(provider)}>{PROVIDERS[provider].label}</button>)}</div>
      <label className="settings-label" htmlFor="llm-model">МОДЕЛЬ · МОЖНО ВВЕСТИ ВРУЧНУЮ</label><input id="llm-model" className="settings-input" list="model-suggestions" value={draft.model} onChange={event=>setDraft(current=>({...current,model:event.target.value}))} placeholder={`например, ${PROVIDERS[draft.provider].defaultModel}`}/><datalist id="model-suggestions">{MODEL_SUGGESTIONS[draft.provider].map(model=><option key={model} value={model}/>)}</datalist>
      <label className="settings-label" htmlFor="llm-api-key">API-КЛЮЧ · {PROVIDERS[draft.provider].envKey}</label><input id="llm-api-key" className="settings-input" type="password" autoComplete="off" spellCheck={false} value={draft.keys[draft.provider]} onChange={event=>setDraft(current=>({...current,keys:{...current.keys,[current.provider]:event.target.value}}))} placeholder={draft.provider==='hydra'?'Ключ Hydra AI':draft.provider==='openrouter'?'Ключ OpenRouter':'Ключ RouterAI'}/>
      <div className="key-warning"><AlertTriangle size={16}/><span>Ключ хранится в localStorage этого браузера. При запросе он проходит через API SEXTANT и передаётся провайдеру; не используйте общий компьютер.</span></div>
      <div className="settings-dialog-footer"><button className="text-button" onClick={onClose}>Отмена</button><button className="primary-button" disabled={!draft.model.trim()} onClick={()=>onSave(draft)}><Save size={15}/> Сохранить настройки</button></div>
    </section>
  </div>;
}
