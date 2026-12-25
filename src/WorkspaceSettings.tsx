import { useState } from "react";
import { Columns3, Grip, Layout, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Plus, Save, SlidersHorizontal, Sun, Trash2 } from "lucide-react";
import { applyLayoutPreset, type LayoutPresetName, type WorkspaceLayoutConfig } from "./layoutPreferences";

type Props = { value: WorkspaceLayoutConfig; onChange: (value: WorkspaceLayoutConfig) => void };
const presets: Array<{name:LayoutPresetName;description:string}> = [
  {name:"Написание",description:"Свободное пространство для текста и заметок."},
  {name:"Персонажи",description:"Больше места для карточек и базы персонажей."},
  {name:"Сюжет",description:"Компактная навигация для схем и ветвлений."},
  {name:"Редактирование",description:"Минимум отвлекающих элементов."},
  {name:"Мир",description:"Широкая панель для энциклопедии и связей."}
];
const accents = ["#a78bfa","#79a9ff","#55c9a5","#e5a45f","#e879a9","#7dc9d8"];
export default function WorkspaceSettings({value,onChange}:Props) {
  const [layoutName,setLayoutName]=useState("");
  const update=(patch:Partial<WorkspaceLayoutConfig>)=>onChange({...value,...patch});
  function saveLayout(){const name=layoutName.trim();if(!name)return;const snapshot={...value,savedLayouts:[]};update({savedLayouts:[...value.savedLayouts.filter(item=>item.name!==name),{id:Math.random().toString(36).slice(2,10),name,config:snapshot}].slice(-20)});setLayoutName("");}
  function loadLayout(id:string){const item=value.savedLayouts.find(layout=>layout.id===id);if(item)onChange({...item.config,savedLayouts:value.savedLayouts});}
  return <section className="workspace-settings">
    <div className="workspace-settings-heading"><div><div className="eyebrow">РАБОЧЕЕ ПРОСТРАНСТВО</div><h2>Конструктор интерфейса</h2><p>Собери удобную среду отдельно для библиотеки и каждой книги. Настройки сохраняются автоматически в этом браузере.</p></div><span className="workspace-settings-icon"><SlidersHorizontal size={20}/></span></div>
    <div className="workspace-settings-card"><div className="workspace-settings-title"><Layout size={17}/><div><b>Готовые раскладки</b><small>Пресеты меняют ширину и плотность панели.</small></div></div><div className="workspace-presets">{presets.map(item=><button key={item.name} className={value.preset===item.name?"active":""} onClick={()=>onChange(applyLayoutPreset(item.name,value))}><b>{item.name}</b><small>{item.description}</small></button>)}</div></div>
    <div className="workspace-settings-grid">
      <div className="workspace-settings-card"><div className="workspace-settings-title"><Columns3 size={17}/><div><b>Панели и раскладка</b><small>Измени ширину ползунком или потяни за тонкую границу панели. Сторону можно переключить здесь.</small></div></div>
        <label className="workspace-control">Ширина боковой панели <strong>{value.sidebarWidth}px</strong><input type="range" min="190" max="480" step="1" value={value.sidebarWidth} onChange={e=>update({sidebarWidth:Number(e.target.value)})}/></label>
        <div className="workspace-control-actions"><button onClick={()=>update({sidebarSide:value.sidebarSide==="left"?"right":"left"})}><Grip size={15}/> Переместить: {value.sidebarSide==="left"?"слева":"справа"}</button><button onClick={()=>update({sidebarCollapsed:!value.sidebarCollapsed,sidebarHidden:false})}>{value.sidebarCollapsed?<PanelLeftOpen size={15}/>:<PanelLeftClose size={15}/>} {value.sidebarCollapsed?"Развернуть":"Свернуть"}</button><button onClick={()=>update({sidebarHidden:!value.sidebarHidden,sidebarCollapsed:false})}>{value.sidebarHidden?"Показать панель":"Скрыть панель"}</button></div>
        <label className="workspace-control">Плотность интерфейса<select value={value.density} onChange={e=>update({density:e.target.value as WorkspaceLayoutConfig["density"]})}><option value="comfortable">Свободная</option><option value="compact">Компактная</option></select></label>
      </div>
      <div className="workspace-settings-card"><div className="workspace-settings-title"><Monitor size={17}/><div><b>Внешний вид</b><small>Тема, акцент, шрифт и масштаб текста.</small></div></div>
        <div className="workspace-theme-options"><button className={value.theme==="midnight"?"active":""} onClick={()=>update({theme:"midnight"})}><Moon size={16}/> Ночная</button><button className={value.theme==="graphite"?"active":""} onClick={()=>update({theme:"graphite"})}><Monitor size={16}/> Графит</button><button className={value.theme==="light"?"active":""} onClick={()=>update({theme:"light"})}><Sun size={16}/> Светлая</button></div>
        <div className="workspace-control"><span>Акцентный цвет</span><div className="workspace-accent-list">{accents.map(color=><button key={color} aria-label={"Акцент "+color} className={value.accent===color?"active":""} style={{"--swatch":color} as React.CSSProperties} onClick={()=>update({accent:color})}/>)}</div></div>
        <label className="workspace-control">Шрифт<select value={value.fontFamily} onChange={e=>update({fontFamily:e.target.value as WorkspaceLayoutConfig["fontFamily"]})}><option value="dm">DM Sans</option><option value="manrope">Manrope</option><option value="system">Системный</option><option value="serif">С засечками</option></select></label>
        <label className="workspace-control">Размер текста <strong>{Math.round(value.fontScale*100)}%</strong><input type="range" min=".85" max="1.3" step=".05" value={value.fontScale} onChange={e=>update({fontScale:Number(e.target.value)})}/></label>
      </div>
    </div>
    <div className="workspace-settings-card"><div className="workspace-settings-title"><Save size={17}/><div><b>Мои раскладки</b><small>Сохраняй собственные сочетания параметров и быстро возвращайся к ним.</small></div></div><div className="workspace-save-layout"><input value={layoutName} onChange={e=>setLayoutName(e.target.value)} placeholder="Название раскладки"/><button disabled={!layoutName.trim()} onClick={saveLayout}><Plus size={15}/> Сохранить</button></div>{value.savedLayouts.length>0?<div className="workspace-saved-list">{value.savedLayouts.map(item=><div key={item.id}><button onClick={()=>loadLayout(item.id)}>{item.name}</button><button aria-label={"Удалить "+item.name} onClick={()=>update({savedLayouts:value.savedLayouts.filter(layout=>layout.id!==item.id)})}><Trash2 size={14}/></button></div>)}</div>:<p className="workspace-settings-hint">Сохранённых раскладок пока нет.</p>}</div>
    <div className="workspace-settings-card workspace-shortcuts"><div className="workspace-settings-title"><SlidersHorizontal size={17}/><div><b>Горячие клавиши</b><small>Работают из любой части мастерской.</small></div></div><p><kbd>Ctrl / ⌘</kbd> + <kbd>K</kbd><span>Перейти к поиску</span></p><p><kbd>Ctrl / ⌘</kbd> + <kbd>Shift</kbd> + <kbd>B</kbd><span>Свернуть или развернуть навигацию</span></p><p><kbd>Alt</kbd> + <kbd>1–5</kbd><span>Быстро переключить пресет</span></p><p><kbd>Esc</kbd><span>Закрыть мобильную навигацию и поиск</span></p></div>
  </section>;
}
