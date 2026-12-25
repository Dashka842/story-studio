import { useMemo, useState } from "react";
import { BookOpen, FlaskConical, Users, Monitor, Tablet, Smartphone, RotateCcw, Play, CheckCircle2, CircleAlert, XCircle, Sparkles, ShieldCheck, MessageSquare, Flag } from "lucide-react";
import type { StudioData, PlotScene, PlotChoice, PlotVariable, RuleExpression, BetaTest, BetaParticipant, BetaFeedback } from "./types";

type Props = { data: StudioData; onDataChange: React.Dispatch<React.SetStateAction<StudioData>>; storyId: string | null };
type Vars = Record<string, string | number | boolean>;
type Issue = { severity: "error" | "warning" | "info"; title: string; detail: string };
const uid = () => "ss-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
const now = () => new Date().toISOString();
function evaluate(rule: RuleExpression, vars: Vars): boolean {
  if (rule.op === "literal") return Boolean(rule.value);
  if (rule.op === "and" || rule.op === "or") return rule.op === "and" ? rule.args.every(x => evaluate(x, vars)) : rule.args.some(x => evaluate(x, vars));
  if (rule.op === "not") return !evaluate(rule.arg, vars);
  if (!("path" in rule)) return false;
  const key = rule.path.replace(/^variables\./, ""), value = vars[key];
  if (rule.op === "exists") return value !== undefined && value !== null && value !== "";
  if (rule.op === "contains") return String(value ?? "").includes(String(rule.value ?? ""));
  if (rule.op === "eq") return value === rule.value || String(value) === String(rule.value);
  if (rule.op === "neq") return !(value === rule.value || String(value) === String(rule.value));
  const a = Number(value), b = Number(rule.value);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  if (rule.op === "gt") return a > b;
  if (rule.op === "gte") return a >= b;
  if (rule.op === "lt") return a < b;
  if (rule.op === "lte") return a <= b;
  return false;
}
function effects(vars: Vars, list: PlotChoice["effects"]): Vars {
  const next = { ...vars };
  list.forEach(item => {
    const value = next[item.variable];
    if (item.operation === "set") next[item.variable] = item.value;
    if (item.operation === "add") next[item.variable] = Number(value ?? 0) + Number(item.value);
    if (item.operation === "subtract") next[item.variable] = Number(value ?? 0) - Number(item.value);
    if (item.operation === "toggle") next[item.variable] = !Boolean(value);
    if (item.operation === "append") next[item.variable] = String(value ?? "") + String(item.value);
    if (item.operation === "remove") next[item.variable] = String(value ?? "").replace(String(item.value), "");
  });
  return next;
}
function initial(variables: PlotVariable[]): Vars { return Object.fromEntries(variables.map(x => [x.key, x.initialValue])); }
function check(scenes: PlotScene[], choices: PlotChoice[], variables: PlotVariable[]): Issue[] {
  if (!scenes.length) return [{ severity: "error", title: "Нет сцен", detail: "Добавь сцены в редакторе сюжета." }];
  const out: Issue[] = [], ids = new Set(scenes.map(x => x.id)), keys = new Set(variables.map(x => x.key));
  const start = [...scenes].sort((a,b) => a.order-b.order)[0];
  const byScene = new Map<string, PlotChoice[]>();
  choices.forEach(c => {
    byScene.set(c.sceneId, [...(byScene.get(c.sceneId) ?? []), c]);
    if (!ids.has(c.sceneId)) out.push({ severity:"error", title:"Источник выбора не найден", detail:c.label });
    if (c.targetSceneId && !ids.has(c.targetSceneId)) out.push({ severity:"error", title:"Переход ведёт в отсутствующую сцену", detail:c.label });
    c.effects.forEach(e => { if (!keys.has(e.variable)) out.push({severity:"error",title:"Неизвестная переменная в последствии",detail:c.label + " → " + e.variable}); });
    const inspect = (r: RuleExpression) => {
      if ("path" in r && !keys.has(r.path.replace(/^variables\./,""))) out.push({severity:"error",title:"Неизвестная переменная в условии",detail:c.label + " → " + r.path});
      else if (r.op === "and" || r.op === "or") r.args.forEach(inspect);
      else if (r.op === "not") inspect(r.arg);
    };
    c.conditions.forEach(inspect);
    if (!c.targetSceneId) out.push({severity:"warning",title:"Выбор без перехода",detail:c.label});
  });
  const reached = new Set<string>([start.id]), queue = [start.id];
  while (queue.length) (byScene.get(queue.shift()!) ?? []).forEach(c => { if (c.targetSceneId && ids.has(c.targetSceneId) && !reached.has(c.targetSceneId)) { reached.add(c.targetSceneId); queue.push(c.targetSceneId); } });
  scenes.forEach(s => {
    if (!reached.has(s.id)) out.push({severity:"warning",title:"Недостижимая сцена",detail:s.title});
    if (!s.isEnding && !(byScene.get(s.id) ?? []).length) out.push({severity:"warning",title:"Возможный тупик",detail:s.title});
    if (s.isEnding && !reached.has(s.id)) out.push({severity:"error",title:"Недостижимая концовка",detail:s.title});
  });
  if (!scenes.some(s => s.isEnding)) out.push({severity:"warning",title:"Нет отмеченных концовок",detail:"Пометь финальные сцены как концовки."});
  return out;
}
export default function PreviewTestingStudio({data,onDataChange,storyId}:Props) {
  const story = data.stories.find(x=>x.id===storyId);
  const [tab,setTab] = useState<"preview"|"tests"|"beta">("preview");
  const [device,setDevice] = useState<"desktop"|"tablet"|"mobile">("desktop");
  const [publicationId,setPublicationId] = useState("");
  const publications = (data.publications??[]).filter(x=>x.storyId===storyId);
  const publication = publications.find(x=>x.id===publicationId);
  const snapshot = Boolean(publication);
  const scenes:PlotScene[] = snapshot ? ((publication!.snapshot.scenes as PlotScene[])??[]) : (data.scenes??[]).filter(x=>x.storyId===storyId&&x.status!=="archived").sort((a,b)=>a.order-b.order);
  const choices:PlotChoice[] = snapshot ? ((publication!.snapshot.choices as PlotChoice[])??[]) : (data.choices??[]).filter(x=>scenes.some(s=>s.id===x.sceneId));
  const variables = snapshot ? [] : (data.plotVariables??[]).filter(x=>x.storyId===storyId);
  const issues = useMemo(()=>check(scenes,choices,variables),[scenes,choices,variables]);
  const [sceneId,setSceneId] = useState("");
  const [vars,setVars] = useState<Vars>(()=>initial(variables));
  const [path,setPath] = useState<string[]>([]);
  const current = scenes.find(x=>x.id===sceneId)??scenes[0];
  const options = current ? choices.filter(c=>c.sceneId===current.id&&c.conditions.every(r=>evaluate(r,vars))) : [];
  const [testReport,setTestReport] = useState<Issue[]|null>(null);
  const [aiReport,setAiReport] = useState("");
  const [aiBusy,setAiBusy] = useState(false);
  const tests = (data.betaTests??[]).filter(x=>x.storyId===storyId);
  const participants = (data.betaParticipants??[]).filter(x=>tests.some(t=>t.id===x.betaTestId));
  const feedback = (data.betaFeedback??[]).filter(x=>tests.some(t=>t.id===x.betaTestId));
  const [testName,setTestName] = useState("");
  const [betaPublication,setBetaPublication] = useState("");
  const [accessMode,setAccessMode] = useState<"invite"|"link">("invite");
  const [expiry,setExpiry] = useState("");
  const [analytics,setAnalytics] = useState(false);
  const [anonymous,setAnonymous] = useState(true);
  const [spoilers,setSpoilers] = useState(true);
  const [personName,setPersonName] = useState("");
  const [personRole,setPersonRole] = useState<BetaParticipant["role"]>("reader");
  const [selectedTest,setSelectedTest] = useState("");
  const [feedbackText,setFeedbackText] = useState("");
  const [feedbackKind,setFeedbackKind] = useState<BetaFeedback["kind"]>("comment");
  const [feedbackScene,setFeedbackScene] = useState("");
  function reset() { setSceneId(scenes[0]?.id??""); setVars(initial(variables)); setPath([]); }
  function selectChoice(choice:PlotChoice) { setVars(v=>effects(v,choice.effects)); setPath(p=>[...p,choice.label]); if(choice.targetSceneId&&scenes.some(s=>s.id===choice.targetSceneId))setSceneId(choice.targetSceneId); }
  function runTests() {
    const report=[...issues], start=[...scenes].sort((a,b)=>a.order-b.order)[0];
    if(start) {
      const queue:Array<{id:string;vars:Vars}>=[{id:start.id,vars:initial(variables)}], seen=new Set<string>(), reached=new Set<string>();
      let count=0;
      while(queue.length&&count<2500) {
        const node=queue.shift()!, signature=node.id+"|"+JSON.stringify(node.vars);
        if(seen.has(signature))continue; seen.add(signature);count++;reached.add(node.id);
        const available=choices.filter(c=>c.sceneId===node.id&&c.conditions.every(r=>evaluate(r,node.vars)));
        if(!available.length&&!scenes.find(s=>s.id===node.id)?.isEnding)report.push({severity:"warning",title:"Тупик в тестовом прохождении",detail:scenes.find(s=>s.id===node.id)?.title??node.id});
        available.forEach(c=>{if(c.targetSceneId&&scenes.some(s=>s.id===c.targetSceneId))queue.push({id:c.targetSceneId,vars:effects(node.vars,c.effects)});});
      }
      scenes.filter(s=>s.isEnding&&!reached.has(s.id)).forEach(s=>report.push({severity:"error",title:"Концовка не достигается с учётом условий",detail:s.title}));
      report.push({severity:"info",title:"Прохождение завершено",detail:"Проверено состояний: "+count+"; достигнуто сцен: "+reached.size+" из "+scenes.length+"."});
      if(count>=2500)report.push({severity:"info",title:"Лимит перебора",detail:"Достигнут лимит 2500 состояний."});
    }
    setTestReport(report);
  }
  async function runAi() {
    setAiBusy(true);setAiReport("");
    try {
      const prompt="Ты тестировщик интерактивных историй. Найди логические дыры, непонятные условия, неподготовленные последствия и слабые концовки. Не выдумывай факты. Верни список: проблема, сцена, почему, как проверить. Данные: "+JSON.stringify({scenes:scenes.map(s=>({id:s.id,title:s.title,body:s.body,isEnding:s.isEnding})),choices,variables});
      const response=await fetch("https://story-studio-gemini.dashahromova842.workers.dev/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:[{role:"user",content:prompt}],studioContext:{selectedStory:story?{title:story.title,genre:story.genre,description:story.description}:null,stories:story?[story]:[],scenes,choices,plotVariables:variables}})});
      if(!response.ok)throw new Error("Ошибка ИИ: "+response.status);
      const result=await response.json() as {reply?:string;text?:string;message?:string};
      setAiReport(result.reply??result.text??result.message??JSON.stringify(result));
    } catch(e) { setAiReport("Не удалось выполнить ИИ-тест: "+(e instanceof Error?e.message:"неизвестная ошибка")); }
    finally {setAiBusy(false);}
  }
  function createTest() {
    const pub=publications.find(x=>x.id===betaPublication);
    if(!storyId||!pub||!testName.trim())return;
    const item:BetaTest={id:uid(),storyId,publicationId:pub.id,name:testName.trim(),status:"active",accessMode,anonymousFeedback:anonymous,collectAnalytics:analytics,createdAt:now(),expiresAt:expiry||undefined,spoilerProtection:spoilers};
    onDataChange(prev=>({...prev,betaTests:[...(prev.betaTests??[]),item]}));setTestName("");setExpiry("");
  }
  function invite(testId:string) {
    if(!testId||!personName.trim())return;
    const campaign=tests.find(t=>t.id===testId);
    if(!campaign||campaign.status!=="active"||(campaign.expiresAt&&new Date(campaign.expiresAt+"T23:59:59").getTime()<Date.now()))return;
    const item:BetaParticipant={id:uid(),betaTestId:testId,displayName:personName.trim(),role:personRole,accessStatus:"invited",invitedAt:now()};
    onDataChange(prev=>({...prev,betaParticipants:[...(prev.betaParticipants??[]),item]}));setPersonName("");
  }
  function addFeedback() {
    const targetTest=selectedTest||tests[0]?.id;
    if(!targetTest||!feedbackText.trim())return;
    const item:BetaFeedback={id:uid(),betaTestId:targetTest,sceneId:feedbackScene||undefined,kind:feedbackKind,body:feedbackText.trim(),createdAt:now()};
    onDataChange(prev=>({...prev,betaFeedback:[...(prev.betaFeedback??[]),item]}));setFeedbackText("");
  }
  const width=device==="desktop"?"100%":device==="tablet"?"768px":"390px";
  return <section className="preview-studio">
    <header className="preview-header"><div><span className="eyebrow">READ · TEST · BETA</span><h2>Предпросмотр и тестирование</h2><p>Читай глазами пользователя, проверяй ветви и собирай отзывы отдельно от рукописи.</p></div><b>{story?.title??"Книга не выбрана"}</b></header>
    <nav className="preview-tabs"><button className={tab==="preview"?"active":""} onClick={()=>setTab("preview")}><BookOpen size={15}/> Предпросмотр</button><button className={tab==="tests"?"active":""} onClick={()=>setTab("tests")}><FlaskConical size={15}/> Тестирование</button><button className={tab==="beta"?"active":""} onClick={()=>setTab("beta")}><Users size={15}/> Бета-тест</button></nav>
    {tab==="preview"&&<div className="preview-panel">
      <div className="preview-toolbar"><div className="preview-devices"><button className={device==="desktop"?"active":""} onClick={()=>setDevice("desktop")}><Monitor size={15}/> Компьютер</button><button className={device==="tablet"?"active":""} onClick={()=>setDevice("tablet")}><Tablet size={15}/> Планшет</button><button className={device==="mobile"?"active":""} onClick={()=>setDevice("mobile")}><Smartphone size={15}/> Смартфон</button></div><label>Снимок <select value={publicationId} onChange={e=>{setPublicationId(e.target.value);setSceneId("");setPath([]);}}><option value="">Текущая рукопись</option>{publications.map(p=><option key={p.id} value={p.id}>{p.name} · v{p.version}</option>)}</select></label></div>
      <div className="preview-frame" style={{maxWidth:width}}>{!scenes.length?<div className="preview-empty"><BookOpen size={28}/><b>Нет сцен для чтения</b><p>Добавь сцены или выбери снимок публикации.</p></div>:<><div className="reader-top"><b>{publication?.name??story?.title}</b><small>{snapshot?"Снимок публикации":"Предпросмотр рукописи"}</small></div><article className="reader-page">{current&&<><div className="reader-progress"><span style={{width:Math.min(100,Math.max(5,(path.length+1)/(scenes.length+1)*100))+"%"}}/></div><small>{current.chapter??"История"}</small><h1>{current.title}</h1><div className="reader-body">{current.body.split(/\n{2,}/).map((p,i)=><p key={i}>{p}</p>)}</div>{current.isEnding&&<div className="reader-ending"><Flag size={15}/> Концовка</div>}{options.length>0&&<div className="reader-choices"><b>Что ты сделаешь?</b>{options.map(c=><button key={c.id} onClick={()=>selectChoice(c)}>{c.label}<span>→</span></button>)}</div>}{!options.length&&!current.isEnding&&<p className="reader-no-choice">Нет доступных выборов в этой сцене.</p>}{current.isEnding&&<button className="preview-primary" onClick={reset}><RotateCcw size={14}/> Начать заново</button>}{path.length>0&&<details><summary>История выборов ({path.length})</summary><ol>{path.map((x,i)=><li key={i}>{x}</li>)}</ol></details>}</>}</article><footer className="reader-bottom"><button onClick={reset}><RotateCcw size={14}/> С начала</button><span>Тестовый режим · данные книги не меняются</span></footer></>}</div>
      <p className="preview-hint"><ShieldCheck size={14}/> Выборы меняют только временное состояние прохождения. Рукопись и канон остаются нетронутыми.</p>
    </div>}
    {tab==="tests"&&<div className="preview-panel"><div className="preview-section-heading"><div><h3>Проверка интерактивной истории</h3><p>Достижимость сцен, тупики, условия, переменные и концовки.</p></div><button className="preview-primary" onClick={runTests}><Play size={14}/> Автопрохождения</button></div><div className="preview-summary"><span><b>{issues.filter(x=>x.severity==="error").length}</b> ошибок</span><span><b>{issues.filter(x=>x.severity==="warning").length}</b> предупреждений</span><span><b>{scenes.length}</b> сцен</span><span><b>{scenes.filter(x=>x.isEnding).length}</b> концовок</span></div><div className="preview-issue-list">{(testReport??issues).map((x,i)=><article key={i} className={"preview-issue "+x.severity}>{x.severity==="error"?<XCircle size={17}/>:x.severity==="warning"?<CircleAlert size={17}/>:<CheckCircle2 size={17}/>}<div><b>{x.title}</b><p>{x.detail}</p></div></article>)}</div><div className="preview-ai-test"><div><Sparkles size={17}/><span><b>ИИ-тестирование</b><small>Редакторский анализ логики и качества ветвлений.</small></span></div><button className="preview-secondary" disabled={aiBusy||!scenes.length} onClick={()=>void runAi()}>{aiBusy?"Анализирую…":"Запустить ИИ-тест"}</button>{aiReport&&<pre>{aiReport}</pre>}</div><p className="preview-hint">Автоматический перебор ограничен 2500 состояниями. ИИ предлагает замечания, но ничего не исправляет автоматически.</p></div>}
    {tab==="beta"&&<div className="preview-panel"><div className="preview-section-heading"><div><h3>Бета-кампании</h3><p>Каждый тест привязан к конкретному снимку публикации.</p></div></div>
      <div className="preview-beta-create"><label>Название<input value={testName} onChange={e=>setTestName(e.target.value)} placeholder="Закрытая бета первой главы"/></label><label>Снимок<select value={betaPublication} onChange={e=>setBetaPublication(e.target.value)}><option value="">Выбери публикацию</option>{publications.map(p=><option key={p.id} value={p.id}>{p.name} · v{p.version}</option>)}</select></label><label>Доступ<select value={accessMode} onChange={e=>setAccessMode(e.target.value as "invite"|"link")}><option value="invite">По приглашению</option><option value="link">Общая ссылка</option></select></label><label>Срок действия<input type="date" value={expiry} onChange={e=>setExpiry(e.target.value)}/></label><label className="preview-check"><input type="checkbox" checked={anonymous} onChange={e=>setAnonymous(e.target.checked)}/> Анонимные отзывы</label><label className="preview-check"><input type="checkbox" checked={analytics} onChange={e=>setAnalytics(e.target.checked)}/> Аналитика — только с отдельным согласием</label><label className="preview-check"><input type="checkbox" checked={spoilers} onChange={e=>setSpoilers(e.target.checked)}/> Защита спойлеров</label><button className="preview-primary" disabled={!testName.trim()||!betaPublication} onClick={createTest}>Создать бета-тест</button></div>
      <div className="preview-beta-list">{tests.map(t=><article key={t.id}><div className="preview-beta-card-head"><div><b>{t.name}</b><small>{publications.find(p=>p.id===t.publicationId)?.name??"Снимок"} · {t.status}</small></div><button className="preview-secondary" onClick={()=>onDataChange(prev=>({...prev,betaTests:(prev.betaTests??[]).map(x=>x.id===t.id?{...x,status:x.status==="active"?"closed":"active"}:x)}))}>{t.status==="active"?"Закрыть":"Возобновить"}</button></div><p className="preview-hint">{t.accessMode==="invite"?"По приглашению":"По ссылке"} · {t.anonymousFeedback?"анонимно":"именные отзывы"} · {t.collectAnalytics?"аналитика включена":"без аналитики"}{t.expiresAt?" · до "+t.expiresAt:""}{t.spoilerProtection?" · спойлеры защищены":""}</p><div className="preview-add-person"><input value={selectedTest===t.id?personName:""} onChange={e=>{setSelectedTest(t.id);setPersonName(e.target.value);}} placeholder="Имя участника"/><select value={personRole} onChange={e=>setPersonRole(e.target.value as BetaParticipant["role"])}><option value="reader">Читатель</option><option value="reviewer">Рецензент</option><option value="tester">Тестировщик</option></select><button disabled={!personName.trim()||t.status!=="active"} onClick={()=>{setSelectedTest(t.id);invite(t.id);}}>Пригласить</button></div>{participants.filter(p=>p.betaTestId===t.id).map(p=><div className="preview-person" key={p.id}><span>{p.displayName} · {p.role} · {p.accessStatus}</span><button onClick={()=>onDataChange(prev=>({...prev,betaParticipants:(prev.betaParticipants??[]).map(x=>x.id===p.id?{...x,accessStatus:x.accessStatus==="revoked"?"invited":"revoked"}:x)}))}>{p.accessStatus==="revoked"?"Вернуть":"Отозвать"}</button></div>)}<div className="preview-beta-feedback"><b>Отзывы ({feedback.filter(f=>f.betaTestId===t.id).length})</b>{feedback.filter(f=>f.betaTestId===t.id).map(f=><p key={f.id}><MessageSquare size={13}/>{t.spoilerProtection?<details><summary>Спойлер скрыт — показать</summary>{f.body}</details>:f.body}</p>)}</div></article>)}</div>
      {tests.length>0&&<div className="preview-feedback-form"><h3>Тестовая форма отзыва</h3><label>Кампания<select value={selectedTest||tests[0].id} onChange={e=>setSelectedTest(e.target.value)}>{tests.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label>Тип<select value={feedbackKind} onChange={e=>setFeedbackKind(e.target.value as BetaFeedback["kind"])}><option value="comment">Комментарий</option><option value="issue">Ошибка</option><option value="rating">Оценка</option><option value="survey">Опрос</option></select></label><label>Сцена<select value={feedbackScene} onChange={e=>setFeedbackScene(e.target.value)}><option value="">Без привязки</option>{scenes.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label><textarea value={feedbackText} onChange={e=>setFeedbackText(e.target.value)} placeholder="Отзыв или найденная проблема…"/><button className="preview-primary" disabled={!feedbackText.trim()} onClick={addFeedback}>Сохранить отзыв отдельно</button></div>}
      <div className="preview-beta-note"><ShieldCheck size={17}/><p><b>Ограничение текущей версии.</b> Бета-кампании, участники, отзывы и аналитика пока локальные. Приглашения не отправляются, ссылка не создаёт удалённый доступ, срок и отзыв — локальные статусы. Для реальных внешних читателей нужен сервер с авторизацией и токенами. Аналитика выключена по умолчанию; прохождения без согласия не записываются. Отзывы не меняют рукопись.</p></div>
    </div>}
  </section>;
}
