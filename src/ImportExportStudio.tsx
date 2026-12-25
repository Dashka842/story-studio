import { useMemo, useRef, useState } from "react";
import { Archive, BookOpen, Check, Download, FileArchive, FileText, Globe, Import, LockKeyhole, Plus, Printer, ShieldCheck, Trash2, Upload } from "lucide-react";
import type { PublicationSnapshot, StudioData } from "./types";

type Props = { data: StudioData; onDataChange: React.Dispatch<React.SetStateAction<StudioData>>; storyId: string | null };
type ImportCharacter = { name: string; role?: string; appearance?: string; traits?: string; biography?: string; goals?: string; fears?: string; secrets?: string };
type ImportEntity = { type: string; title: string; description?: string; fields?: Record<string, unknown>; tags?: string[] };
type ImportRelation = { from: string; to: string; type: string; description?: string; direction?: "directed" | "undirected" };
type ImportEvent = { title: string; description?: string; dateValue?: string; datePrecision?: "exact" | "approximate" | "unknown" | "range"; participants?: string[]; location?: string };
type ImportClaim = { subject: string; claim: string; truthStatus?: "authorTruth" | "belief" | "false" | "suspected" | "unknown"; readerDisclosure?: "hidden" | "hinted" | "revealed"; sourceDescription?: string };
type ImportPlan = { summary?: string; storyTitle?: string; storyDescription?: string; storyGenre?: string; originalWork?: { title: string; summary?: string; plot?: string; characters?: string[]; ending?: string }; characters: ImportCharacter[]; entities: ImportEntity[]; relations: ImportRelation[]; scenes: Array<{ title: string; body: string; chapter?: string; format?: "prose" | "script" | "interactive" }>; timelineEvents: ImportEvent[]; knowledgeClaims: ImportClaim[]; notes: Array<{ title: string; text: string; category?: string }>; warnings: string[] };
type ImportPreview = { name: string; kind: string; text: string; chapters: Array<{ title: string; body: string }>; characters: string[]; importSource?: "ai" | "local"; backup?: StudioData; warnings: string[]; file?: File; aiAnalysis?: string; importPlan?: ImportPlan };
const uid = () => `ss-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const esc = (value: unknown) => String(value ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const xmlText = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function bytesToText(bytes: Uint8Array) { return new TextDecoder().decode(bytes); }
async function unzipEntries(file: File): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Не удалось прочитать ZIP-архив.");
  const count = view.getUint16(eocd + 10, true), central = view.getUint32(eocd + 16, true);
  const entries = new Map<string, Uint8Array>();
  let offset = central;
  for (let n = 0; n < count; n++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true), compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true), extraLength = view.getUint16(offset + 30, true), commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = bytesToText(bytes.slice(offset + 46, offset + 46 + nameLength));
    const localName = view.getUint16(localOffset + 26, true), localExtra = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localName + localExtra;
    const compressed = bytes.slice(start, start + compressedSize);
    let content: Uint8Array;
    if (method === 0) content = compressed;
    else if (method === 8 && typeof DecompressionStream !== "undefined") {
      const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      content = new Uint8Array(await new Response(stream).arrayBuffer());
    } else { offset += 46 + nameLength + extraLength + commentLength; continue; }
    entries.set(name, content);
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
function htmlToText(source: string) {
  const doc = new DOMParser().parseFromString(source, "text/html");
  doc.querySelectorAll("script,style,nav,header,footer").forEach(node => node.remove());
  const blocks = [...doc.body.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,blockquote,section,article,div")];
  const rows = blocks.filter(node => ![...node.children].some(child => blocks.includes(child as Element) && ["SECTION","ARTICLE","DIV"].includes(child.tagName)))
    .map(node => {
      const value = (node.textContent ?? "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim();
      if (!value) return "";
      const heading = node.tagName.match(/^H([1-6])$/);
      return heading ? "#".repeat(Number(heading[1])) + " " + value : value;
    }).filter(Boolean);
  return (rows.length ? rows : [(doc.body.textContent ?? "").replace(/\u00a0/g, " ")]).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
function splitChapters(text: string) {
  const lines = text.split(/\r?\n/);
  const heading = /^(?:глава|часть|пролог|эпилог|chapter|part|prologue|epilogue)\s*(?:№|#)?\s*[\dIVXLCDMА-ЯA-Z.-]*.*$/i;
  const sections: Array<{ title: string; body: string }> = [];
  let title = "Начало", body: string[] = [];
  for (const line of lines) {
    if (heading.test(line.trim()) && body.join("\n").trim()) { sections.push({ title, body: body.join("\n").trim() }); title = line.trim(); body = []; }
    else if (heading.test(line.trim()) && !body.join("\n").trim()) title = line.trim();
    else body.push(line);
  }
  if (body.join("\n").trim()) sections.push({ title, body: body.join("\n").trim() });
  return sections.length ? sections : [{ title: "Импортированный текст", body: text.trim() }];
}
type LocalSection = { title: string; body: string; kind: "characters" | "locations" | "entities" | "scenes" | "original" | "notes" | "metadata" };
function stripInvisibleFormatting(value: string) {
  // Remove zero-width, bidi, soft-hyphen, variation-selector and other formatting
  // code points that can split otherwise ordinary Russian headings and names.
  return value.replace(/[\u00AD\u034F\u061C\u115F-\u1160\u17B4-\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/gu, "");
}
function cleanHeading(line: string) {
  return stripInvisibleFormatting(line.normalize("NFKC")).trim()
    .replace(/^\s*(?:#{1,6}\s*)?/, "")
    .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s📌🎬👤🌍🗺️📝📖📚✨🔹🔸▪️•*-]+/u, "")
    .replace(/^\s*\d+(?:\.\d+)*(?:[.)])?\s*(?:[—–:.)-]\s*)?/, "")
    .replace(/^\s*(?:\*\*|__|~~)(.*?)(?:\*\*|__|~~)\s*$/, "$1")
    .replace(/[：:]\s*$/, "").trim();
}
function normalizeLookalikeLetters(value: string) {
  // Many editors/OCR tools mix Latin and Cyrillic glyphs that look identical.
  // Normalize only the small set of common visual confusables used in headings/names.
  const map: Record<string,string> = {
    A:"А", B:"В", C:"С", E:"Е", H:"Н", K:"К", M:"М", O:"О", P:"Р", T:"Т", X:"Х", Y:"У",
   a:"а", c:"с", e:"е", k:"к", m:"м", o:"о", p:"р", t:"т", x:"х", y:"у",
    Α:"А", Β:"В", Ε:"Е", Ζ:"З", Η:"Н", Ι:"І", Κ:"К", Μ:"М", Ν:"Н", Ο:"О", Ρ:"Р", Τ:"Т", Υ:"У", Χ:"Х",
    α:"а", β:"в", ε:"е", ι:"і", κ:"к", ν:"н", ο:"о", ρ:"р", τ:"т", υ:"у", χ:"х"
  };
  return stripInvisibleFormatting(value.normalize("NFKC")).replace(/[ABCEHKMOPTXabcekmoptxyΑΒΕΖΗΙΚΜΝΟΡΤΥΧαβεικνορτυχ]/gu, character => map[character] ?? character);
}
function classifyHeading(raw: string): LocalSection["kind"] | null {
  const h=normalizeLookalikeLetters(cleanHeading(raw)).toLocaleLowerCase("ru-RU").replace(/[.!?]+$/,"").replace(/\s+/g," ");
  if(!h || h.length>120) return null;
  if(/^(персонажи|герои|действующие лица|главные герои|character(?:s)?)(?=$|[\s:—–(])/.test(h)) return "characters";
  if(/^(локации|места|география|место действия|locations?|places?)(?=$|[\s:—–(])/.test(h)) return "locations";
  if(/^(оригинал|оригинальное произведение|канон оригинала|анимация внутри мира|оригинальная история|original work)(?=$|[\s:—–(])/.test(h)) return "original";
  if(/^(организации|предметы|артефакты|объекты|правила мира|organizations?|items?|artifacts?|world rules)(?=$|[\s:—–(])/.test(h)) return "entities";
  if(/^(пролог|эпилог|глава(?:\s|$)|часть(?:\s|$)|сцена(?:\s|$)|эпизод(?:\s|$)|маршрут(?:ы|\s|$)|финал(?:ы|\s|$)|концовк(?:а|и|и)\b|chapter(?:\s|$)|part(?:\s|$)|prologue|epilogue)(?=$|[\s:—–(])/.test(h)) return "scenes";
  if(/^(название|жанр|основа|концепция|аннотация|основная история|сеттинг|завязка|сюжет|хронология|сцены|руты и концовки|руты|три стратегии взаимодействия|стратегии взаимодействия|ключевые механики|механики|заметки|идеи|отношения|связи|предыстория|мир|описание истории)(?=$|[\s:—–(])/.test(h)) return "metadata";
  return null;
}
function isLikelyHeading(line: string, previous = "", next = "") {
  const raw=stripInvisibleFormatting(line.normalize("NFKC")).trim();
  if(!raw || raw.length>140) return false;
  if(/^#{1,6}\s+/.test(raw)) return true;
  if(classifyHeading(raw)) return true;
  const cleaned=cleanHeading(raw);
  if(/^[А-ЯЁ0-9][А-ЯЁ0-9\s—–:,.()«»"№#/-]{2,}$/.test(cleaned) && cleaned.length<100) return true;
  // Unknown mixed-case lines stay in the current section. This is deliberate:
  // character names and short biography lines must never become accidental headings.
  return false;
}
function cleanImportedDescription(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const seen = new Set<string>();
  const lines = value.replace(/\r/g, "").split("\n").map(line => line.trimEnd()).filter(line => {
    const normalized = normalizeLookalikeLetters(line).trim().toLocaleLowerCase("ru-RU");
    if (!normalized) return true;
    // Section labels are not character biography content.
    if (/^(?:мужские лиды|женские лиды|главные герои|второстепенные персонажи|персонажи оригинала|персонажи новой истории)(?:\s*\([^)]*\))?\s*$/i.test(normalized)) return false;
    if (seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  });
  const result = lines.join("\n").trim();
  return result || undefined;
}
function mergeImportedRecords<T extends { name?: string; title?: string }>(preferred: T[], fallback: T[], keyName: "name" | "title"): T[] {
  const result = new Map<string, T>();
  for (const item of fallback) {
    const key = String(item[keyName] ?? "").trim().toLocaleLowerCase("ru-RU");
    if (key) result.set(key, item);
  }
  for (const item of preferred) {
    const key = String(item[keyName] ?? "").trim().toLocaleLowerCase("ru-RU");
    if (!key) continue;
    const previous = result.get(key);
    result.set(key, previous ? { ...previous, ...Object.fromEntries(Object.entries(item).filter(([, value]) => value !== undefined && value !== null && value !== "")) } as T : item);
  }
  return [...result.values()];
}
function parseLocalStructure(text: string): { sections: LocalSection[]; plan: ImportPlan; title?: string } {
  const lines=stripInvisibleFormatting(text).replace(/\r/g,"").replace(/^\uFEFF/,"").split("\n");
  const rawSections:Array<{title:string;body:string[];kind:LocalSection["kind"]}>=[];
  let current={title:"Общий материал",body:[] as string[],kind:"notes" as LocalSection["kind"]};
  const flush=()=>{if(current.body.join("\n").trim())rawSections.push({...current,body:current.body});};
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(isLikelyHeading(line,lines[i-1]??"",lines[i+1]??"")){
      const title=cleanHeading(line);
      const normalizedTitle=normalizeLookalikeLetters(title.replace(/^#{1,6}\s*/,"").replace(/^\*\*(.*?)\*\*$/,"$1"));
      const words=normalizedTitle.split(/\s+/);
      const looksLikeNestedCharacter= current.kind==="characters" && !classifyHeading(title) && words.length>=2 && words.length<=7
        && words.every((word,index)=>index===0 ? /^[А-ЯЁA-Z][\p{L}\p{M}'’.-]*$/u.test(word) : /^(?:[А-ЯЁA-Z][\p{L}\p{M}'’.-]*|де|ван|фон|дер|да|del|de|van|von)$/u.test(word));
      if(looksLikeNestedCharacter){
        current.body.push(normalizedTitle);
        continue;
      }
      flush();
      current={title,body:[],kind:classifyHeading(title)??"notes"};
    } else current.body.push(line);
  }
  flush();
  if(!rawSections.length) rawSections.push({title:"Исходный материал",body:lines,kind:"notes"});
  const sections=rawSections.map(s=>({title:s.title,body:s.body.join("\n").trim(),kind:s.kind}));
  const characters:ImportCharacter[]=[];
  const entities:ImportEntity[]=[];
  const scenes:Array<{title:string;body:string;chapter?:string;format?:"prose"|"script"|"interactive"}>=[];
  const notes:Array<{title:string;text:string;category?:string}>=[];
  let originalWork:ImportPlan["originalWork"];
  const addCharacter=(name:string,description:string,role?:string)=>{
    const normalized=name.trim().replace(/^[«"']|[»"']$/g,"").replace(/\s+/g," ");
    if(normalized.length<3||normalized.length>90||characters.some(x=>x.name.toLocaleLowerCase("ru-RU")===normalized.toLocaleLowerCase("ru-RU")))return;
    characters.push({name:normalized,role:role||description.trim()||"Указан(а) в разделе персонажей",biography:description.trim()||undefined});
  };
  for(const section of sections){
    const body=section.body;
    if(!body)continue;
    if(section.kind==="characters"){
      let active:{name:string;description:string[];role?:string}|null=null;
      const save=()=>{if(active)addCharacter(active.name,active.description.join("\n").trim(),active.role);active=null;};
      for(const row of body.split("\n")){
        const raw=stripInvisibleFormatting(row.normalize("NFKC")).trim();
        if(!raw){if(active)active.description.push("");continue;}
        // Normalize rich-text formatting before checking numbered character entries.
        const value=normalizeLookalikeLetters(raw).replace(/^(?:[-*•▪️]\s+|\d+[.)]\s+)/u,"").trim();
        const roleLabel=value.match(/^(?:злодейка|героиня|герой|главная героиня|главный герой|роль\s+гг)\s*\([^)]*\)\s*[:—-]\s*(.+)$/i);
        const labelledName=value.match(/^(?:персонаж|имя)\s*[:—-]\s*(.+)$/i);
        const candidate=roleLabel?.[1]??labelledName?.[1]??value;
        const routeTag=candidate.match(/\s*\((скрытый\s+рут|секретный\s+рут|hidden\s+route)\)\s*$/i);
        const candidateName=routeTag?candidate.slice(0,routeTag.index).trim():candidate;
        const split=candidateName.match(/^([^—–:|]{2,80})\s*(?:[—–:|]\s*)(.+)$/);
        const name=(split?.[1]??candidateName).trim();
        const tokens=name.split(/\s+/);
        const looksLikeName=tokens.length>=2&&tokens.length<=7&&tokens.every((word,index)=>index===0
          ? /^[А-ЯЁA-Z][\p{L}\p{M}'’.-]*$/u.test(word)
          : /^(?:[А-ЯЁA-Z][\p{L}\p{M}'’.-]*|де|ван|фон|дер|да|del|de|van|von)$/u.test(word));
        const explicit=/^(?:[-*•▪️]\s+|\d+[.)]\s+)/u.test(raw);
        const numberedName=/^\d+[.)]\s+/u.test(raw) && looksLikeName && !/[.!?]$/.test(name);
        if(roleLabel||labelledName||(split&&looksLikeName)||(explicit&&looksLikeName)||numberedName||looksLikeName&&!/[.!?]$/.test(name)){
          save();
          active={name,description:split?.[2]?[split[2]]:[],role:roleLabel?value.slice(0,value.indexOf(":")).trim():routeTag?.[1]??undefined};
        }else if(active)active.description.push(raw);
      }
      save();
      notes.push({title:section.title,text:body,category:"Персонажи — исходное описание"});
    }else if(section.kind==="locations"||section.kind==="entities"){
      const type=section.kind==="locations"?"Локация":/^(организации|organizations?)/i.test(section.title)?"Организация":/^(предметы|артефакты|объекты|items?|artifacts?)/i.test(section.title)?"Предмет":"Правило мира";
      for(const row of body.split("\n")){
        const value=normalizeLookalikeLetters(row.trim().replace(/^(?:[-*•▪️]\s+|\d+[.)]\s+)/,""));
        if(!value)continue;
        const match=value.match(/^([^—–:|]{2,100})\s*(?:[—–:|]\s*)(.+)$/);
        if(type==="Локация"||section.kind==="entities")entities.push({type,title:(match?.[1]??value).trim(),description:match?.[2]?.trim()??""});
      }
      notes.push({title:section.title,text:body,category:section.kind==="locations"?"Локации — исходное описание":"Сущности — исходное описание"});
    }else if(section.kind==="original"){
      const first=body.split("\n").map(x=>x.trim()).find(Boolean);
      originalWork={title:first?.replace(/^(?:название\s*[:—-]\s*)/i,"")||section.title,summary:body};
      notes.push({title:"Оригинальное произведение — "+section.title,text:body,category:"Оригинал внутри мира"});
    }else if(section.kind==="scenes"){
      const isScene=/^(пролог|эпилог|глава|часть|сцена|эпизод|маршрут|финал|chapter|part|prologue|epilogue)/i.test(section.title);
      if(isScene){
        const nested=body.split(/\r?\n/);
        const sceneHeading=/^(?:сцена|эпизод)\s*(?:№|#)?\s*\d+[\s.:—–-]*(.*)$/i;
        const chunks:Array<{title:string;body:string[]}>=[];
        let active:{title:string;body:string[]}|null=null;
        for(const row of nested){
          const heading=cleanHeading(row);
          const match=heading.match(sceneHeading);
          if(match){
            if(active?.body.join("\n").trim())chunks.push(active);
            active={title:heading,body:match[1]?[match[1]]:[]};
          }else if(active)active.body.push(row);
        }
        if(active?.body.join("\n").trim())chunks.push(active);
        if(chunks.length)chunks.forEach(chunk=>scenes.push({title:section.title+" — "+chunk.title,body:chunk.body.join("\n").trim(),chapter:section.title,format:"prose"}));
        else scenes.push({title:section.title,body,format:"prose"});
      }else notes.push({title:section.title,text:body,category:"Сценарные разделы"});
    }else{
      notes.push({title:section.title,text:body,category:section.kind==="metadata"?"Авторская концепция":"Импортированные разделы"});
    }
  }
  const metadataText=normalizeLookalikeLetters(text);
  const titleMatch=metadataText.match(/(?:название\s+(?:нашей\s+)?истории|название\s+книги|рабочее\s+название)\s*[:—-]\s*([^\n]+)/i);
  const genreMatch=metadataText.match(/(?:^|\n)\s*(?:🎭\s*)?жанр\s*[:—-]\s*([^\n]+)/i);
  const descriptionLine=metadataText.match(/(?:^|\n)\s*(?:описание\s+(?:нашей\s+)?истории|описание\s+книги|аннотация)\s*[:—-]\s*([^\n]+)/i);
  const descriptionSection=sections.find(section=>/^(?:аннотация|описание(?:\s+истории|\s+книги)?)$/i.test(section.title.trim()));
  const storyDescription=(descriptionLine?.[1]??descriptionSection?.body)?.trim();
  const originalMatch=metadataText.match(/(?:название\s+оригинала|оригинальное\s+произведение)\s*[:—-]\s*([^\n]+)/i);
  if(originalMatch&&!originalWork)originalWork={title:originalMatch[1].trim()};
  const plan:ImportPlan={summary:"Локальный разбор по структуре документа и явным маркерам. Смысл текста не додумывался.",storyTitle:titleMatch?.[1]?.trim().replace(/^[«“”\"]|[»“”\"]$/g,"").trim(),storyDescription,storyGenre:genreMatch?.[1]?.trim(),originalWork,characters,entities,relations:[],scenes,timelineEvents:[],knowledgeClaims:[],notes,warnings:[]};
  if(!sections.some(s=>s.kind!=="notes"))plan.warnings.push("Не найдены узнаваемые структурные заголовки. Исходный текст сохранён без догадок.");
  if(!characters.length)plan.warnings.push("Не удалось выделить карточки персонажей из раздела «Персонажи». Проверь оформление имён в этом разделе.");
  if(!scenes.length)plan.warnings.push("Сцены не созданы: не найдены явные заголовки глав, пролога или эпизодов.");
  return {sections,plan,title:titleMatch?.[1]?.trim()};
}
async function parseDocument(file: File): Promise<{ text: string; kind: string }> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "txt" || ext === "md" || ext === "markdown") return { text: await file.text(), kind: ext.toUpperCase() };
  if (ext === "html" || ext === "htm") return { text: htmlToText(await file.text()), kind: "HTML" };
  if (ext === "csv") return { text: (await file.text()).split(/\r?\n/).map(line => line.split(",").map(cell => cell.trim()).join(" | ")).join("\n"), kind: "CSV" };
  if (ext === "docx" || ext === "epub" || ext === "xlsx" || ext === "zip") {
    const entries = await unzipEntries(file);
    if (ext === "zip") {
      const backup = [...entries.entries()].find(([name]) => name.toLowerCase().endsWith(".json"));
      if (backup) return { text: bytesToText(backup[1]), kind: "JSON внутри ZIP" };
      const doc = [...entries.entries()].find(([name]) => /\.(docx|epub|txt|md|html|csv)$/i.test(name));
      if (!doc) throw new Error("В архиве не найден поддерживаемый документ или JSON-резервная копия.");
      const nested = new File([doc[1]], doc[0].split("/").pop() ?? "import.txt");
      return parseDocument(nested);
    }
    if (ext === "docx") {
      const xml = entries.get("word/document.xml");
      if (!xml) throw new Error("В DOCX не найден основной текст документа.");
      const doc = new DOMParser().parseFromString(bytesToText(xml), "application/xml");
      const paragraphs = [...doc.getElementsByTagName("w:p")].map(p => {
        const value = [...p.getElementsByTagName("w:t")].map(t => t.textContent ?? "").join("").trim();
        if (!value) return "";
        const style = p.getElementsByTagName("w:pStyle")[0]?.getAttribute("w:val")?.toLowerCase() ?? "";
        const headingLevel = style.match(/(?:heading|заголовок|title)([1-6])?/i);
        if (headingLevel) return "#".repeat(Number(headingLevel[1] ?? 1)) + " " + value;
        const hasNumbering = p.getElementsByTagName("w:numPr").length > 0;
        return hasNumbering ? "- " + value : value;
      }).filter(Boolean);
      return { text: paragraphs.join("\n"), kind: "DOCX" };
    }
    if (ext === "epub") {
      const container = entries.get("META-INF/container.xml");
      if (!container) throw new Error("В EPUB отсутствует container.xml.");
      const root = new DOMParser().parseFromString(bytesToText(container), "application/xml");
      const opfPath = root.getElementsByTagName("rootfile")[0]?.getAttribute("full-path");
      if (!opfPath) throw new Error("Не найден OPF-файл EPUB.");
      const opf = new DOMParser().parseFromString(bytesToText(entries.get(opfPath) ?? new Uint8Array()), "application/xml");
      const base = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";
      const manifest = new Map([...opf.getElementsByTagName("item")].map(item => [item.getAttribute("id") ?? "", item.getAttribute("href") ?? ""]));
      const spine = [...opf.getElementsByTagName("itemref")].map(item => manifest.get(item.getAttribute("idref") ?? "")).filter(Boolean);
      const parts = spine.map(path => { const normalized = (base + path!).replace(/\/\.\//g, "/"); const entry = entries.get(normalized) ?? entries.get(path!); return entry ? htmlToText(bytesToText(entry)) : ""; }).filter(Boolean);
      return { text: parts.join("\n\n"), kind: "EPUB" };
    }
    const shared = entries.get("xl/sharedStrings.xml");
    const sheet = entries.get("xl/worksheets/sheet1.xml");
    if (!sheet) throw new Error("Не найден первый лист XLSX.");
    const sharedDoc = shared ? new DOMParser().parseFromString(bytesToText(shared), "application/xml") : null;
    const strings = sharedDoc ? [...sharedDoc.getElementsByTagName("si")].map(si => [...si.getElementsByTagName("t")].map(t => t.textContent ?? "").join("")) : [];
    const doc = new DOMParser().parseFromString(bytesToText(sheet), "application/xml");
    const rows = [...doc.getElementsByTagName("row")].map(row => [...row.getElementsByTagName("c")].map(cell => { const value = cell.getElementsByTagName("v")[0]?.textContent ?? ""; return cell.getAttribute("t") === "s" ? strings[Number(value)] ?? "" : value; }).join(" | "));
    return { text: rows.join("\n"), kind: "XLSX" };
  }
  if (ext === "json") return { text: await file.text(), kind: "JSON" };
  if (["png","jpg","jpeg","webp","gif","svg"].includes(ext ?? "")) return { text: "", kind: "IMAGE" };
  throw new Error("Этот формат пока не поддерживается.");
}
function makeZip(files: Array<{ name: string; data: string | Uint8Array }>) {
  const encoder = new TextEncoder(), chunks: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  const crcTable = new Uint32Array(256);
  for (let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;crcTable[n]=c>>>0;}
  const crc=(data:Uint8Array)=>{let c=0xffffffff;for(const b of data)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
  const u16=(v:number)=>new Uint8Array([v&255,(v>>>8)&255]);
  const u32=(v:number)=>new Uint8Array([v&255,(v>>>8)&255,(v>>>16)&255,(v>>>24)&255]);
  const join=(parts:Uint8Array[])=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;};
  for(const file of files){const name=encoder.encode(file.name),data=typeof file.data==="string"?encoder.encode(file.data):file.data,check=crc(data);
    const local=join([u32(0x04034b50),u16(20),u16(0x0800),u16(0),u16(0),u16(0),u32(check),u32(data.length),u32(data.length),u16(name.length),u16(0),name,data]);chunks.push(local);
    central.push(join([u32(0x02014b50),u16(20),u16(20),u16(0x0800),u16(0),u16(0),u16(0),u32(check),u32(data.length),u32(data.length),u16(name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset),name]));offset+=local.length;
  }
  const directory=join(central),end=join([u32(0x06054b50),u16(0),u16(0),u16(files.length),u16(files.length),u32(directory.length),u32(offset),u16(0)]);
  return new Blob([...chunks,directory,end],{type:"application/zip"});
}
function download(blob: Blob, name: string) { const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500); }
function docxBlob(title:string,body:string) {
  const paragraphs=body.split(/\r?\n/).map(line=>`<w:p><w:r><w:t xml:space="preserve">${xmlText(line)}</w:t></w:r></w:p>`).join("");
  const documentXml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>${xmlText(title)}</w:t></w:r></w:p>${paragraphs}<w:sectPr/></w:body></w:document>`;
  const types=`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
  const rels=`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  return makeZip([{name:"[Content_Types].xml",data:types},{name:"_rels/.rels",data:rels},{name:"word/document.xml",data:documentXml}]);
}
function epubBlob(title:string,body:string) {
  const xhtml=`<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${xmlText(title)}</title></head><body><h1>${xmlText(title)}</h1>${body.split(/\r?\n\r?\n/).map(p=>`<p>${xmlText(p).replace(/\n/g,"<br/>")}</p>`).join("")}</body></html>`;
  const opf=`<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">${uid()}</dc:identifier><dc:title>${xmlText(title)}</dc:title><dc:language>ru</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapter"/></spine></package>`;
  const nav=`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="chapter.xhtml">${xmlText(title)}</a></li></ol></nav></body></html>`;
  return makeZip([{name:"mimetype",data:"application/epub+zip"},{name:"META-INF/container.xml",data:'<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'},{name:"OEBPS/content.opf",data:opf},{name:"OEBPS/nav.xhtml",data:nav},{name:"OEBPS/chapter.xhtml",data:xhtml}]);
}
function publicFields(value:unknown):unknown { if(Array.isArray(value))return value.map(publicFields); if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value as Record<string,unknown>).filter(([key])=>!/(secret|private|author|note|hidden|spoiler|draft|internal)/i.test(key)).map(([key,item])=>[key,publicFields(item)])); return value; }
function safeSnapshot(data:StudioData,storyId:string,universeId?:string,includeTimeline=true,includeImages=true) {
  const story=data.stories.find(item=>item.id===storyId);
  const chosenUniverse=universeId ?? story?.activeUniverseId ?? data.universes?.find(item=>item.storyId===storyId&&item.kind==="canon")?.id;
  const inUniverse=(item:{universeId?:string})=>!item.universeId || !chosenUniverse || item.universeId===chosenUniverse;
  const scenes=(data.scenes??[]).filter(item=>item.storyId===storyId && item.status==="ready" && inUniverse(item));
  const sceneIds=new Set(scenes.map(item=>item.id));
  return { format:"story-studio-publication",version:1,story,characters:data.characters.filter(item=>item.storyId===storyId && inUniverse(item)).map(({secrets,notes,fears,...item})=>({...item,secrets:undefined,notes:undefined,fears:undefined})),entities:(data.entities??[]).filter(item=>item.storyId===storyId && !item.archived && inUniverse(item)).map(item=>({...item,fields:publicFields(item.fields) as Record<string,unknown>,customFields:(item.customFields??[]).filter(field=>!/(secret|private|author|note|hidden|spoiler|draft|internal)/i.test(field.name))})),relations:(data.relations??[]).filter(item=>item.storyId===storyId && !item.hidden && item.visibility==="reader").map(({notes,metadata,...item})=>({...item,notes:undefined,metadata:undefined})),scenes,choices:(data.choices??[]).filter(item=>sceneIds.has(item.sceneId)),timelineEvents:includeTimeline?(data.timelineEvents??[]).filter(item=>item.storyId===storyId && inUniverse(item)):[],assets:includeImages?(data.assets??[]).filter(item=>item.storyId===storyId && item.mimeType.startsWith("image/")).map(({dataUrl,...item})=>({...item,dataUrl})):[] };
}
function interactiveHtml(title:string,scenes:Array<{id:string;title:string;body:string;isEnding?:boolean}>,choices:Array<{sceneId:string;label:string;targetSceneId?:string}>,assets:Array<{name:string;dataUrl?:string}> = []) {
  const cards=scenes.map((scene,index)=>{
    const options=choices.filter(choice=>choice.sceneId===scene.id);
    const controls=options.map(choice=>choice.targetSceneId?'<button class="choice" data-target="'+esc(choice.targetSceneId)+'">'+esc(choice.label)+'</button>':'<p class="choice-note">'+esc(choice.label)+'</p>').join("");
    return '<section class="scene" id="scene-'+esc(scene.id)+'" '+(index?"hidden":"")+'><h2>'+esc(scene.title)+'</h2><div class="body">'+esc(scene.body).replace(/\r?\n/g,"<br>")+'</div>'+(scene.isEnding?'<strong class="ending">Концовка</strong>':"")+'<div class="choices">'+controls+'</div></section>';
  }).join("");
  const gallery=assets.filter(item=>item.dataUrl).map(item=>'<figure><img src="'+item.dataUrl+'" alt="'+esc(item.name)+'"><figcaption>'+esc(item.name)+'</figcaption></figure>').join("");
  const script="document.querySelectorAll('.choice[data-target]').forEach(button=>button.addEventListener('click',()=>{const target=button.dataset.target;const next=document.getElementById('scene-'+target);if(!next)return;document.querySelectorAll('.scene').forEach(scene=>scene.hidden=true);next.hidden=false;window.scrollTo({top:0,behavior:'smooth'});}));";
  return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><style>body{font:17px/1.7 Georgia,serif;max-width:780px;margin:0 auto;padding:28px 20px;background:#f7f4ee;color:#29251f}h1{font-size:30px}.scene{padding:22px 0}.scene h2{font-size:24px}.body{white-space:normal}.choices{display:grid;gap:10px;margin-top:24px}.choice{padding:13px 16px;border:1px solid #78664f;border-radius:8px;background:#fffaf0;color:#29251f;text-align:left;font:inherit;cursor:pointer}.choice:hover{background:#efe5d4}.choice-note{color:#665c4e}.ending{display:block;margin-top:20px;color:#77613d}.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}.gallery img{width:100%;height:auto}.gallery figcaption{font-size:12px}</style><main><h1>'+esc(title)+'</h1>'+(scenes.length?'<p>Интерактивная версия · '+scenes.length+' сцен</p>':'')+cards+'</main>'+(gallery?'<aside class="gallery">'+gallery+'</aside>':"")+'<script>'+script+'</script></html>';
}
function snapshotText(snapshot:Record<string,unknown>) {
  const story=snapshot.story as {title?:string;description?:string}|undefined;
  const scenes=(snapshot.scenes as Array<{title:string;body:string;chapter?:string}>|undefined)??[];
  return [story?.title??"История",story?.description??"",...scenes.map(scene=>`\n## ${scene.chapter ? scene.chapter+" — " : ""}${scene.title}\n\n${scene.body}`)].join("\n");
}

export default function ImportExportStudio({data,onDataChange,storyId}:Props) {
  const inputRef=useRef<HTMLInputElement>(null);
  const [preview,setPreview]=useState<ImportPreview|null>(null);
  const [targetStory,setTargetStory]=useState(storyId??data.stories[0]?.id??"");
  const [importMode,setImportMode]=useState<"scenes"|"notes"|"backup">("scenes");
  const [replaceBackup,setReplaceBackup]=useState(false);
  const [busy,setBusy]=useState(false);
  const [aiBusy,setAiBusy]=useState(false);
  const [aiError,setAiError]=useState("");
  const [error,setError]=useState("");
  const [exportScope,setExportScope]=useState<"book"|"scenes"|"characters"|"knowledge"|"timeline">("book");
  const [exportFormat,setExportFormat]=useState("docx");
  const [publishName,setPublishName]=useState("");
  const [publishUniverse,setPublishUniverse]=useState("");
  const [includeTimeline,setIncludeTimeline]=useState(true);
  const [includeImages,setIncludeImages]=useState(true);
  const [rightsConfirmed,setRightsConfirmed]=useState(false);
  const [activeTab,setActiveTab]=useState<"import"|"export"|"publish">("import");
  const [lastImportUndo,setLastImportUndo]=useState<{storyId:string;label:string;before:Partial<StudioData>}|null>(null);
  const selectedStory=data.stories.find(item=>item.id===targetStory);
  const importMatchStats=useMemo(()=>{
    const plan=preview?.importPlan;
    if(!plan||!targetStory)return null;
    const existingCharacters=(data.characters??[]).filter(item=>item.storyId===targetStory);
    const existingEntities=(data.entities??[]).filter(item=>item.storyId===targetStory);
    const existingScenes=(data.scenes??[]).filter(item=>item.storyId===targetStory);
    const characterMatches=plan.characters.filter(item=>existingCharacters.some(existing=>existing.name.trim().toLocaleLowerCase()===item.name.trim().toLocaleLowerCase())).length;
    const entityMatches=plan.entities.concat(plan.originalWork?[{type:"Произведение",title:plan.originalWork.title}]:[]).filter(item=>existingEntities.some(existing=>existing.title.trim().toLocaleLowerCase()===item.title.trim().toLocaleLowerCase())).length;
    const sceneMatches=plan.scenes.filter(item=>existingScenes.some(existing=>existing.title.trim().toLocaleLowerCase()===item.title.trim().toLocaleLowerCase())).length;
    return {characterMatches,entityMatches,sceneMatches,newCharacters:plan.characters.length-characterMatches,newEntities:plan.entities.length+Number(Boolean(plan.originalWork))-entityMatches,newScenes:plan.scenes.length-sceneMatches};
  },[preview,targetStory,data.characters,data.entities,data.scenes]);
  const storyRevisions=(data.revisions??[]).filter(item=>item.storyId===targetStory).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const publications=(data.publications??[]).filter(item=>item.storyId===targetStory).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const stats=useMemo(()=>({scenes:(data.scenes??[]).filter(item=>item.storyId===targetStory).length,characters:data.characters.filter(item=>item.storyId===targetStory).length,entities:(data.entities??[]).filter(item=>item.storyId===targetStory).length,events:(data.timelineEvents??[]).filter(item=>item.storyId===targetStory).length}),[data,targetStory]);
  async function inspectFile(file:File) {
    setError("");setPreview(null);setBusy(true);
    try {
      const parsed=await parseDocument(file);
      if(parsed.kind==="IMAGE"){setPreview({name:file.name,kind:parsed.kind,text:"",chapters:[],characters:[],file,warnings:["Изображение будет добавлено в библиотеку материалов."]});return;}
      if(parsed.kind.startsWith("JSON")) {
        const value=JSON.parse(parsed.text);
        if(value && Array.isArray(value.stories) && Array.isArray(value.characters)) {
          setPreview({name:file.name,kind:"Резервная копия Story Studio",text:"Распознана структура резервной копии. Можно восстановить её целиком или объединить с текущими данными.",chapters:[],characters:[],backup:value as StudioData,warnings:["Восстановление целиком заменит текущую библиотеку. Перед подтверждением скачай текущую резервную копию."]});return;
        }
        setPreview({name:file.name,kind:"JSON",text:parsed.text,chapters:splitChapters(parsed.text),characters:[],warnings:["JSON не похож на резервную копию Story Studio; будет импортирован как текстовая заметка."]});return;
      }
      const local=parseLocalStructure(parsed.text);
      const chapters=local.plan.scenes.length?local.plan.scenes.map(s=>({title:s.title,body:s.body})):[{title:"Исходный материал",body:parsed.text}];
      setPreview({name:file.name,kind:parsed.kind,text:parsed.text,chapters,characters:local.plan.characters.map(x=>x.name),importPlan:local.plan,importSource:"local",warnings:[`Локально распознано разделов: ${local.sections.length}. ИИ не использовался.`,`Классификация: ${local.sections.map(section=>`${section.title} → ${section.kind}`).join(" · ")}`,"Все разделы исходника сохраняются; неоднозначные блоки остаются заметками."]});
    } catch(e) { setError(e instanceof Error?e.message:"Не удалось прочитать файл."); }
    finally {setBusy(false);}
  }
  async function analyzeImport() {
    if(!preview || !preview.text.trim() || aiBusy)return;
    const sourceName=preview.name;
    const sourceText=preview.text;
    setAiBusy(true);setAiError("");setError("");
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),75000);
    try {
      const instructions = `Ты — структурный редактор-архивариус. Твоя задача — НЕ переписывать и НЕ улучшать концепцию автора, а извлечь сведения из присланного материала и разложить их по разделам Story Studio.
ЖЁСТКИЕ ПРАВИЛА:
1) Сохраняй авторский замысел, имена, формулировки, характеры, мотивации, причинность, жанр, маршруты и концовки. Не предлагай собственную версию сюжета и не исправляй автора.
2) Не добавляй выдуманные факты. Если сведения неполные — оставь поле пустым или отметь неопределённость в warnings.
3) Разделяй оригинальное произведение внутри мира и основную историю, а также знания игрока и знания героини. Архив — только интерфейс игрока; героиня не видит его и не знает больше игрока.
4) Разделяй канон оригинальной анимации, задумку новой истории, факты мира, секреты персонажей и рабочие идеи. Не превращай гипотезы в подтверждённый канон.
5) Каждую сцену/главу сохраняй максимально близко к исходнику. Для длинного описания маршрута допускается сцена-резюме, но не теряй условия, риски и финалы.
6) Каждую главу/сцену сохраняй отдельной сценой, не складывай весь документ в одну.\n7) Обязательно извлеки название основной истории и оригинального произведения внутри мира. Оригинал подробно сохрани в originalWork и отдельной заметке.\n8) Не считай упоминания, роли и названия персонажами: включай только самостоятельных действующих лиц.\n9) Верни ТОЛЬКО валидный JSON, без Markdown и вступления. Не оборачивай JSON в строку.
ФОРМАТ:
{
 "summary":"краткое описание состава импорта",\n "storyTitle":"название основной истории, если прямо указано",\n "storyDescription":"авторская аннотация основной истории, только если прямо есть в исходнике",\n "storyGenre":"жанр, только если прямо указан",\n "originalWork":{"title":"название оригинального произведения внутри мира","summary":"его концепция и роль","plot":"подробный пересказ канона оригинала","characters":["персонажи оригинала"],"ending":"исходная концовка"},
 "characters":[{"name":"","role":"","appearance":"","traits":"","biography":"","goals":"","fears":"","secrets":""}],
 "entities":[{"type":"Локация/Организация/Предмет/Мир/Правило/Произведение/Другое","title":"","description":"","fields":{},"tags":[]}],
 "relations":[{"from":"точное имя сущности/персонажа","to":"точное имя сущности/персонажа","type":"родство/романтика/союз/вражда/служба/связь","description":"","direction":"directed"}],
 "scenes":[{"title":"","body":"сохрани существенные подробности","chapter":"","format":"prose"}],
 "timelineEvents":[{"title":"","description":"","dateValue":"","datePrecision":"unknown","participants":[],"location":""}],
 "knowledgeClaims":[{"subject":"имя персонажа/сущности или пусто","claim":"один конкретный факт/секрет/убеждение","truthStatus":"authorTruth","readerDisclosure":"hidden","sourceDescription":"раздел исходного файла"}],
 "notes":[{"title":"","text":"","category":"Авторская задумка"}],
 "warnings":[]
}
Включай только содержимое, реально присутствующее в исходном тексте. Для knowledgeClaims: authorTruth — объективная авторская правда; belief — убеждение персонажа; false — заведомая ложь; suspected — подозрение; unknown — неизвестно. readerDisclosure hidden — читателю ещё не раскрыто. Не делай вывод о скрытом знании, если текст его не подтверждает. Максимум 30 персонажей, 50 сущностей, 60 сцен, 80 claims, 60 событий и 80 заметок. Если исходник содержит больше, укажи это в warnings.`;
      const aiSettings={...(data.aiSettings??{}),...(data.aiSettings?.storyOverrides?.[targetStory]??{})};
      const provider=aiSettings.provider??"auto";
      const response=await fetch("https://story-studio-gemini.dashahromova842.workers.dev/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({provider,messages:[{role:"user",content:instructions+"\n\nРазбери файл «"+preview.name+"». Текст передан отдельным вложением."}],studioContext:{mode:aiSettings.mode??"executor",profile:aiSettings.profile??"general",profileInstructions:"Импорт — извлечение и классификация исходного материала. Не редактируй концепцию, не предлагай альтернативный сюжет. Возвращай JSON-план импорта.",allowedActions:[],generation:{temperature:0.1,maxOutputTokens:8192},attachments:[{id:"import-source",name:preview.name,mimeType:"text/plain",textContent:sourceText.slice(0,80000)}]}}),signal:controller.signal});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok) {
        const diagnostics=Array.isArray(payload.attempted)?payload.attempted.map((item:any)=>[
          item.provider,
          item.status?String(item.status):"",
          item.error||item.reason||(item.skipped?"пропущен":"")
        ].filter(Boolean).join(": ")).filter(Boolean).join(" · "):"";
        throw new Error([payload.error||"ИИ-сервис не ответил.",diagnostics?("Диагностика: "+diagnostics):""].filter(Boolean).join(" "));
      }
      const raw=typeof payload.reply==="string"?payload.reply:(payload.reply&&typeof payload.reply==="object"?JSON.stringify(payload.reply):"");
      const cleaned=raw.replace(/^﻿/,"").replace(/^\s*```(?:json)?\s*/i,"").replace(/\s*```\s*$/,"").trim();
      let parsed:Partial<ImportPlan>;
      try { parsed=JSON.parse(cleaned) as Partial<ImportPlan>; }
      catch {
        const start=cleaned.indexOf("{"), end=cleaned.lastIndexOf("}");
        if(start<0||end<=start)throw new Error("ИИ вернул ответ не в формате JSON. Повтори разбор или выбери другой провайдер.");
        parsed=JSON.parse(cleaned.slice(start,end+1)) as Partial<ImportPlan>;
      }
      const plan:ImportPlan={
        summary:String(parsed.summary??"Структурированный разбор исходного файла."),
        storyTitle:typeof parsed.storyTitle==="string"?parsed.storyTitle.trim():undefined,
        storyDescription:typeof parsed.storyDescription==="string"?parsed.storyDescription.trim():undefined,
        storyGenre:typeof parsed.storyGenre==="string"?parsed.storyGenre.trim():undefined,
        originalWork:parsed.originalWork&&typeof parsed.originalWork.title==="string"?parsed.originalWork:undefined,
        characters:Array.isArray(parsed.characters)?Array.from(new Map(parsed.characters.filter(x=>x&&typeof x.name==="string"&&x.name.trim()).map(x=>[x.name.trim().toLocaleLowerCase(),{...x,name:x.name.trim()}])).values()):[],
        entities:Array.isArray(parsed.entities)?parsed.entities.filter(x=>x&&typeof x.title==="string"):[],
        relations:Array.isArray(parsed.relations)?parsed.relations.filter(x=>x&&typeof x.from==="string"&&typeof x.to==="string"):[],
        scenes:Array.isArray(parsed.scenes)?parsed.scenes.filter(x=>x&&typeof x.title==="string"&&typeof x.body==="string"):[],
        timelineEvents:Array.isArray(parsed.timelineEvents)?parsed.timelineEvents.filter(x=>x&&typeof x.title==="string"):[],
        knowledgeClaims:Array.isArray(parsed.knowledgeClaims)?parsed.knowledgeClaims.filter(x=>x&&typeof x.claim==="string"):[],
        notes:Array.isArray(parsed.notes)?parsed.notes.filter(x=>x&&typeof x.title==="string"&&typeof x.text==="string"):[],
        warnings:Array.isArray(parsed.warnings)?parsed.warnings.map(String):[]
      };
      const localFallback=parseLocalStructure(sourceText).plan;
      const usedLocalFallback:string[]=[];
      const mergeCount=(before:number, after:number, label:string)=>{if(after>before)usedLocalFallback.push("дополнены локально: "+label);};
      const oldCharacters=plan.characters.length, oldScenes=plan.scenes.length, oldEntities=plan.entities.length, oldNotes=plan.notes.length;
      plan.characters=mergeImportedRecords(plan.characters,localFallback.characters,"name") as ImportCharacter[];
      plan.scenes=mergeImportedRecords(plan.scenes,localFallback.scenes,"title") as ImportPlan["scenes"];
      plan.entities=mergeImportedRecords(plan.entities,localFallback.entities,"title") as ImportEntity[];
      plan.notes=mergeImportedRecords(plan.notes,localFallback.notes,"title") as ImportPlan["notes"];
      mergeCount(oldCharacters,plan.characters.length,"персонажи");
      mergeCount(oldScenes,plan.scenes.length,"сцены");
      mergeCount(oldEntities,plan.entities.length,"сущности");
      mergeCount(oldNotes,plan.notes.length,"заметки");
      if(!plan.originalWork&&localFallback.originalWork)plan.originalWork=localFallback.originalWork;
      plan.characters=plan.characters.map(character=>({
        ...character,
        role: cleanImportedDescription(character.role),
        appearance: cleanImportedDescription(character.appearance),
        traits: cleanImportedDescription(character.traits),
        biography: cleanImportedDescription(character.biography),
        goals: cleanImportedDescription(character.goals),
        fears: cleanImportedDescription(character.fears),
        secrets: cleanImportedDescription(character.secrets)
      })).filter(character=>Boolean(character.name?.trim()));
      if(!plan.storyTitle)plan.storyTitle=localFallback.storyTitle;
      if(!plan.storyGenre)plan.storyGenre=localFallback.storyGenre;
      if(usedLocalFallback.length)plan.warnings.push("ИИ не извлёк часть разделов; сохранены локально распознанные материалы: "+usedLocalFallback.join(", ")+".");
      if(!plan.characters.length&&!plan.entities.length&&!plan.scenes.length&&!plan.notes.length&&!plan.originalWork)throw new Error("ИИ вернул пустой план. Ничего не импортировано.");
      if(!plan.scenes.length)plan.warnings.push("Сцены не извлечены. Подтверждение импорта будет заблокировано.");
      if(!plan.characters.length)plan.warnings.push("Персонажи не извлечены. Проверь исходный файл.");
      const bioCount=plan.characters.filter(x=>[x.biography,x.appearance,x.traits,x.goals,x.fears,x.secrets].some(v=>typeof v==="string"&&v.trim().length>80)).length;
      if(bioCount>0)plan.warnings=plan.warnings.filter(w=>!/биограф/i.test(w));
      setPreview(current=>current && current.name===sourceName && current.text===sourceText ? {...current,importPlan:plan,importSource:"ai",aiAnalysis:plan.summary||"ИИ завершил структурированный разбор."}:current);
    }catch(e){
      const message=e instanceof Error ? (e.name==="AbortError" ? "Разбор превысил лимит ожидания. Исходный документ и локальный план сохранены — можно повторить попытку." : e.message) : "Не удалось разобрать структуру. Проверь файл и повтори запрос.";
      setAiError(message);
    }
    finally{clearTimeout(timeout);setAiBusy(false);}
  }
  async function confirmImport() {
    if(!preview)return;
    if(preview.backup) {
      if(replaceBackup) { if(!window.confirm("Точно заменить все текущие данные резервной копией? Сначала скачай текущую копию."))return; onDataChange({...preview.backup,schemaVersion:6}); }
      else { const incoming=preview.backup; onDataChange(prev=>{ const merged={...prev} as StudioData; for(const key of Object.keys(incoming) as Array<keyof StudioData>){ const current=prev[key] as unknown, added=incoming[key] as unknown; if(Array.isArray(current)&&Array.isArray(added)){ (merged as unknown as Record<string,unknown>)[key as string]=[...current,...added.filter((item:any)=>!current.some((existing:any)=>item?.id && existing?.id===item.id))]; } else if(current===undefined && added!==undefined){ (merged as Record<string,unknown>)[key as string]=added; } } return merged; }); }
      setPreview(null);return;
    }
    if(preview.kind==="IMAGE") {
      const file=preview.file;if(!file)return;
      if(file.size>650000){setError("Изображение больше 650 КБ. Уменьши его перед добавлением, чтобы не переполнить локальное хранилище.");return;}
      const dataUrl=await new Promise<string>(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.readAsDataURL(file);});
      onDataChange(prev=>({...prev,assets:[...(prev.assets??[]),{id:uid(),storyId:targetStory||undefined,name:file.name,mimeType:file.type||"image/*",size:file.size,dataUrl,tags:["import"],createdAt:new Date().toISOString()}]}));setPreview(null);return;
    }
    if(!targetStory){setError("Сначала создай или выбери книгу.");return;}
    if(preview.importPlan) {
      const plan=preview.importPlan, now=new Date().toISOString();
      if(preview.importSource!=="local" && (!plan.scenes.length || !plan.characters.length)) { setError("Импорт остановлен: в плане отсутствуют сцены или персонажи. Ничего не сохранено."); return; }
      const story=data.stories.find(item=>item.id===targetStory);
      const before:Partial<StudioData>={stories:data.stories,characters:data.characters,entityTypes:data.entityTypes,entities:data.entities,scenes:data.scenes,timelineEvents:data.timelineEvents,relations:data.relations,knowledgeClaims:data.knowledgeClaims,notes:data.notes,revisions:data.revisions,auditLog:data.auditLog};
      const batchId=uid();
      const universeId=story?.activeUniverseId??(data.universes??[]).find(item=>item.storyId===targetStory&&item.kind==="canon")?.id;
      const seenCharacterNames=new Set<string>();
      const cleanValueForImport=(value?:string)=>Boolean(value?.trim());
      const nonEmptyMerge=<T extends object>(current:T,incoming:Record<string,unknown>):T=>{
        const merged={...current} as Record<string,unknown>;
        for(const [key,value] of Object.entries(incoming))if(typeof value==="string"&&value.trim())merged[key]=value.trim();
        return merged as T;
      };
      const existingCharacters=new Map(data.characters.filter(item=>item.storyId===targetStory).map(item=>[item.name.trim().toLocaleLowerCase(),item]));
      const characterUpdates=plan.characters.flatMap(item=>{
        const key=item.name.trim().toLocaleLowerCase();const existing=existingCharacters.get(key);
        if(!key||!existing||seenCharacterNames.has(key))return [];
        seenCharacterNames.add(key);
        const merged=nonEmptyMerge(existing,{role:cleanValueForImport(item.role)&&item.role!.trim().length<=120?item.role:undefined,appearance:item.appearance,traits:item.traits,biography:item.biography,goals:item.goals,fears:item.fears,secrets:item.secrets});
        return JSON.stringify(merged)===JSON.stringify(existing)?[]:[{...merged,id:existing.id,storyId:existing.storyId,notes:existing.notes,avatarImage:existing.avatarImage,universeId:existing.universeId,baseCharacterId:existing.baseCharacterId,sourceRecordId:existing.sourceRecordId,originRecordId:existing.originRecordId}];
      });
      const updatedCharacterIds=new Set(characterUpdates.map(item=>item.id));
      const newCharacters=plan.characters.filter(item=>{const key=item.name.trim().toLocaleLowerCase();if(!key||seenCharacterNames.has(key)||existingCharacters.has(key))return false;seenCharacterNames.add(key);return true;}).map(item=>({id:uid(),storyId:targetStory,name:item.name.trim(),role:item.role??"Не указана",appearance:item.appearance??"",traits:item.traits??"",biography:item.biography??"",goals:item.goals??"",fears:item.fears??"",secrets:item.secrets??"",notes:"Импортировано из «"+preview.name+"». Сверено с исходным материалом."}));
      const characterSeeds = plan.characters.map(item => ({
        type: "Персонаж",
        title: item.name,
        description: [item.role, item.biography, item.traits].filter(Boolean).join(String.fromCharCode(10, 10)),
        fields: {
          role: item.role ?? "",
          appearance: item.appearance ?? "",
          traits: item.traits ?? "",
          biography: item.biography ?? "",
          goals: item.goals ?? "",
          fears: item.fears ?? "",
          secrets: item.secrets ?? ""
        },
        tags: ["импорт", "персонаж"]
      }));
      const originalWorkSeed = plan.originalWork ? [{type:"Произведение",title:plan.originalWork.title,description:[plan.originalWork.summary,plan.originalWork.plot,plan.originalWork.ending].filter(Boolean).join("\n\n"),fields:{summary:plan.originalWork.summary??"",plot:plan.originalWork.plot??"",characters:plan.originalWork.characters??[],ending:plan.originalWork.ending??""},tags:["импорт","оригинал","произведение"]}] : [];
      const allEntitySeeds = [...characterSeeds, ...plan.entities, ...originalWorkSeed];
      const typeNames=[...new Set(allEntitySeeds.map(item=>item.type||"Другое"))];
      const typeIds=new Map<string,string>();
      const newTypes=typeNames.filter(name=>!(data.entityTypes??[]).some(item=>item.storyId===targetStory&&item.name.toLocaleLowerCase()===name.toLocaleLowerCase())).map(name=>{const id=uid();typeIds.set(name,id);return{id,name,storyId:targetStory,description:"Тип создан при структурированном импорте.",schemaVersion:1,fields:[],createdAt:now,updatedAt:now};});
      for(const name of typeNames){const found=(data.entityTypes??[]).find(item=>item.storyId===targetStory&&item.name.toLocaleLowerCase()===name.toLocaleLowerCase());if(found)typeIds.set(name,found.id);}
      const entityIds=new Map<string,string>();
      const existingEntities=(data.entities??[]).filter(existing=>existing.storyId===targetStory);
      const entityUpdates=allEntitySeeds.flatMap(item=>{
        const typeName=(item.type||"Другое").toLocaleLowerCase();
        const existing=existingEntities.find(candidate=>candidate.title.trim().toLocaleLowerCase()===item.title.trim().toLocaleLowerCase()&&(data.entityTypes??[]).find(t=>t.id===candidate.typeId)?.name.toLocaleLowerCase()===typeName);
        if(!existing)return [];
        entityIds.set(item.title.trim().toLocaleLowerCase(),existing.id);
        const incomingFields={...(item.fields??{}),description:item.description??""};
        const fields={...existing.fields,...Object.fromEntries(Object.entries(incomingFields).filter(([,value])=>value!==undefined&&value!==null&&value!==""))};
        const tags=[...new Set([...(existing.tags??[]),...(item.tags??[]),"import"])];
        const updated={...existing,fields,tags,updatedAt:now};
        return JSON.stringify({...existing,updatedAt:now})===JSON.stringify(updated)?[]:[updated];
      });
      const newEntities=allEntitySeeds.filter(item=>!existingEntities.some(existing=>existing.title.trim().toLocaleLowerCase()===item.title.trim().toLocaleLowerCase()&&(data.entityTypes??[]).find(t=>t.id===existing.typeId)?.name.toLocaleLowerCase()===(item.type||"Другое").toLocaleLowerCase())).map(item=>{const id=uid();entityIds.set(item.title.trim().toLocaleLowerCase(),id);return{id,storyId:targetStory,universeId,typeId:typeIds.get(item.type||"Другое")!,title:item.title.trim(),fields:{...(item.fields??{}),description:item.description??""},tags:[...new Set([...(item.tags??[]),"import"])],createdAt:now,updatedAt:now};});
      for(const item of allEntitySeeds){const found=(data.entities??[]).find(existing=>existing.storyId===targetStory&&existing.title.trim().toLocaleLowerCase()===item.title.trim().toLocaleLowerCase());if(found)entityIds.set(item.title.trim().toLocaleLowerCase(),found.id);}
      const existingScenes=(data.scenes??[]).filter(scene=>scene.storyId===targetStory);
      const sceneUpdates=plan.scenes.flatMap(item=>{
        const existing=existingScenes.find(scene=>scene.title.trim().toLocaleLowerCase()===item.title.trim().toLocaleLowerCase());
        if(!existing||existing.body.trim()===item.body.trim())return [];
        return [{...existing,body:item.body,chapter:item.chapter??existing.chapter,format:item.format??existing.format,updatedAt:now}];
      });
      const newScenes=plan.scenes.filter(item=>!existingScenes.some(existing=>existing.title.trim().toLocaleLowerCase()===item.title.trim().toLocaleLowerCase())).map((item,index)=>({id:uid(),storyId:targetStory,universeId,title:item.title,body:item.body,format:item.format??"prose",order:existingScenes.length+index+1,chapter:item.chapter,status:"draft" as const,tags:["import"],createdAt:now,updatedAt:now}));
      const newEvents=plan.timelineEvents.filter(item=>!(data.timelineEvents??[]).some(existing=>existing.storyId===targetStory&&existing.title.trim().toLocaleLowerCase()===item.title.trim().toLocaleLowerCase())).map(item=>({id:uid(),storyId:targetStory,universeId,title:item.title,description:item.description,dateValue:item.dateValue,datePrecision:item.datePrecision??"unknown",participantEntityIds:(item.participants??[]).map(name=>entityIds.get(name.trim().toLocaleLowerCase())).filter((id):id is string=>Boolean(id)),locationEntityId:item.location?entityIds.get(item.location.trim().toLocaleLowerCase()):undefined}));
      const newRelations=plan.relations.map(item=>({fromEntityId:entityIds.get(item.from.trim().toLocaleLowerCase()),toEntityId:entityIds.get(item.to.trim().toLocaleLowerCase()),type:item.type,description:item.description,direction:item.direction??"directed"})).filter((item):item is {fromEntityId:string;toEntityId:string;type:string;description:string|undefined;direction:"directed"|"undirected"}=>Boolean(item.fromEntityId&&item.toEntityId)).filter(item=>!(data.relations??[]).some(existing=>existing.storyId===targetStory&&existing.fromEntityId===item.fromEntityId&&existing.toEntityId===item.toEntityId&&existing.type===item.type)).map(item=>({id:uid(),storyId:targetStory,universeId,...item,visibility:"author" as const,status:"active" as const}));
      const newClaims=plan.knowledgeClaims.filter(item=>!(data.knowledgeClaims??[]).some(existing=>existing.storyId===targetStory&&existing.claim.trim().toLocaleLowerCase()===item.claim.trim().toLocaleLowerCase())).map(item=>({id:uid(),storyId:targetStory,universeId,subjectEntityId:item.subject?entityIds.get(item.subject.trim().toLocaleLowerCase()):undefined,claim:item.claim,truthStatus:item.truthStatus??"unknown",readerDisclosure:item.readerDisclosure??"hidden",sourceDescription:item.sourceDescription??("Импортировано из "+preview.name),updatedAt:now}));
      const sourceNote={id:uid(),storyId:targetStory,title:"Исходный материал — "+preview.name,text:preview.text,category:"Исходники импорта",kind:"note" as const,tags:["import","source",batchId]};
      const originalNote=plan.originalWork?{id:uid(),storyId:targetStory,title:"Оригинальное произведение: "+plan.originalWork.title,text:[plan.originalWork.summary,plan.originalWork.plot,plan.originalWork.characters?.length?"Персонажи: "+plan.originalWork.characters.join(", "):"",plan.originalWork.ending?"Концовка: "+plan.originalWork.ending:""].filter(Boolean).join("\n\n"),category:"Оригинал внутри мира",kind:"note" as const,tags:["import","original",batchId]}:null;
      const newNotes=[...plan.notes.filter(item=>!data.notes.some(existing=>existing.storyId===targetStory&&existing.title.trim().toLocaleLowerCase()===item.title.trim().toLocaleLowerCase())).map(item=>({id:uid(),storyId:targetStory,title:item.title,text:item.text,category:item.category??"Импорт",kind:"note" as const,tags:["import",batchId]})),sourceNote,...(originalNote?[originalNote]:[])];
      const updatedStories=data.stories.map(item=>item.id===targetStory?{...item,title:plan.storyTitle?.trim()||item.title,description:plan.storyDescription?.trim()||item.description,genre:plan.storyGenre?.trim()||item.genre,updatedAt:now}:item);
      const revisionEntries=[
        ...data.characters.filter(item=>updatedCharacterIds.has(item.id)).map(item=>({id:uid(),storyId:targetStory,collection:"characters" as const,recordId:item.id,title:item.name,snapshot:{...item} as Record<string,unknown>,createdAt:now,reason:"Перед обновлением при импорте «"+preview.name+"»"})),
        ...existingEntities.filter(item=>entityUpdates.some(updated=>updated.id===item.id)).map(item=>({id:uid(),storyId:targetStory,universeId:item.universeId,collection:"entities" as const,recordId:item.id,title:item.title,snapshot:{...item,fields:{...item.fields},tags:[...(item.tags??[])]} as Record<string,unknown>,createdAt:now,reason:"Перед обновлением при импорте «"+preview.name+"»"})),
        ...existingScenes.filter(item=>sceneUpdates.some(updated=>updated.id===item.id)).map(item=>({id:uid(),storyId:targetStory,universeId:item.universeId,collection:"scenes" as const,recordId:item.id,title:item.title,snapshot:{...item,tags:[...item.tags]} as Record<string,unknown>,createdAt:now,reason:"Перед обновлением при импорте «"+preview.name+"»"}))
      ];
      const metadataChanged=Boolean(story&&((plan.storyTitle?.trim()&&plan.storyTitle.trim()!==story.title)||(plan.storyDescription?.trim()&&plan.storyDescription.trim()!==story.description)||(plan.storyGenre?.trim()&&plan.storyGenre.trim()!==story.genre)));
      setLastImportUndo({storyId:targetStory,label:preview.name,before});
      onDataChange(prev=>({...prev,stories:updatedStories,characters:[...prev.characters.filter(item=>!updatedCharacterIds.has(item.id)),...characterUpdates,...newCharacters],entityTypes:[...(prev.entityTypes??[]),...newTypes],entities:[...(prev.entities??[]).filter(item=>!entityUpdates.some(updated=>updated.id===item.id)),...entityUpdates,...newEntities],scenes:[...(prev.scenes??[]).filter(item=>!sceneUpdates.some(updated=>updated.id===item.id)),...sceneUpdates,...newScenes],timelineEvents:[...(prev.timelineEvents??[]),...newEvents],relations:[...(prev.relations??[]),...newRelations],knowledgeClaims:[...(prev.knowledgeClaims??[]),...newClaims],notes:[...prev.notes,...newNotes],revisions:[...(prev.revisions??[]),...revisionEntries],auditLog:metadataChanged?[...(prev.auditLog??[]),{id:uid(),storyId:targetStory,actor:"author" as const,action:"import.metadata.updated",targetType:"story",targetId:targetStory,summary:"Метаданные книги обновлены импортом «"+preview.name+"»",createdAt:now}]:prev.auditLog}));
      setError("");
      setPreview(null);
      return;
    }
    if(importMode==="notes") {
      onDataChange(prev=>({...prev,notes:[...prev.notes,{id:uid(),title:preview.name,text:preview.text,category:"Импорт",storyId:targetStory,kind:"note",tags:["import"]}]}));
    } else {
      const newScenes=preview.chapters.map((chapter,index)=>({id:uid(),storyId:targetStory,title:chapter.title,body:chapter.body,format:"prose" as const,order:index+1,status:"draft" as const,tags:["import"],createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}));
      const selectedNames=preview.characters;
      const newCharacters=selectedNames.map(name=>({id:uid(),name,role:"Не определена — проверить после импорта",storyId:targetStory,traits:"",notes:`Предложено при импорте файла «${preview.name}». Требует проверки автором.`}));
      onDataChange(prev=>({...prev,scenes:[...(prev.scenes??[]),...newScenes],characters:[...prev.characters,...newCharacters]}));
    }
    setPreview(null);
  }
  function exportBook(format=exportFormat) {
    if(!selectedStory)return;
    const base={story:selectedStory,characters:data.characters.filter(x=>x.storyId===targetStory),notes:data.notes.filter(x=>x.storyId===targetStory),entities:(data.entities??[]).filter(x=>x.storyId===targetStory),relations:(data.relations??[]).filter(x=>x.storyId===targetStory),scenes:(data.scenes??[]).filter(x=>x.storyId===targetStory),choices:(data.choices??[]).filter(choice=>(data.scenes??[]).some(scene=>scene.id===choice.sceneId&&scene.storyId===targetStory)),timelineEvents:(data.timelineEvents??[]).filter(x=>x.storyId===targetStory)};
    const title=selectedStory.title;
    let body="";
    if(exportScope==="book")body=snapshotText(base as unknown as Record<string,unknown>);
    if(exportScope==="scenes")body=(base.scenes as Array<{title:string;body:string}>).map(x=>`## ${x.title}\n\n${x.body}`).join("\n\n");
    if(exportScope==="characters")body=base.characters.map(x=>`## ${x.name}\n\nРоль: ${x.role}\n\n${x.traits}\n\n${x.notes}`).join("\n\n");
    if(exportScope==="knowledge")body=base.entities.map(x=>`## ${x.title}\n\n${JSON.stringify(x.fields??{},null,2)}`).join("\n\n");
    if(exportScope==="timeline")body=base.timelineEvents.map(x=>`## ${x.title}\n\n${x.description??""}`).join("\n\n");
    if(format==="json"){download(new Blob([JSON.stringify(base,null,2)],{type:"application/json"}),`${title}-export.json`);return;}
    if(format==="md"){download(new Blob([`# ${title}\n\n${body}`],{type:"text/markdown;charset=utf-8"}),`${title}.md`);return;}
    if(format==="html"){
      if(exportScope==="book"||exportScope==="scenes") download(new Blob([interactiveHtml(title,base.scenes,base.choices)],{type:"text/html;charset=utf-8"}),title+"-interactive.html");
      else { const html="<!doctype html><html lang=\"ru\"><meta charset=\"utf-8\"><title>"+esc(title)+"</title><body><main><h1>"+esc(title)+"</h1>"+body.split("\n\n").map(p=>"<p>"+esc(p).replace(/\n/g,"<br>")+"</p>").join("")+"</main></body></html>"; download(new Blob([html],{type:"text/html;charset=utf-8"}),title+".html"); }
      return;
    }
    if(format==="docx"){download(docxBlob(title,body),`${title}.docx`);return;}
    if(format==="epub"){download(epubBlob(title,body),`${title}.epub`);return;}
    if(format==="pdf"){const w=window.open("","_blank");if(!w){setError("Разреши всплывающие окна для печати в PDF.");return;}w.document.write(`<!doctype html><html lang="ru"><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:16px/1.65 Georgia,serif;max-width:760px;margin:60px auto;white-space:pre-wrap}h1{font-size:28px}</style><h1>${esc(title)}</h1><article>${esc(body)}</article><script>window.onload=()=>window.print()<\/script></html>`);w.document.close();return;}
  }
  function createPublication(status:"draft"|"published") {
    if(!selectedStory)return;
    if(status==="published"&&!rightsConfirmed){setError("Подтверди права на материалы и проверь состав публикации.");return;}
    const snapshot=safeSnapshot(data,targetStory,publishUniverse||undefined,includeTimeline,includeImages);
    const version=publications.reduce((max,p)=>Math.max(max,p.version),0)+1;
    const item:PublicationSnapshot={id:uid(),storyId:targetStory,universeId:publishUniverse||undefined,name:publishName.trim()||`${selectedStory.title} — версия ${version}`,channel:"local",status,version,snapshot,createdAt:new Date().toISOString(),publishedAt:status==="published"?new Date().toISOString():undefined};
    onDataChange(prev=>({...prev,publications:[...(prev.publications??[]),item]}));setError("");
  }
  function downloadPublication(item:PublicationSnapshot) {
    const scenes=(item.snapshot.scenes as Array<{id:string;title:string;body:string;isEnding?:boolean}>|undefined)??[];
    const choices=(item.snapshot.choices as Array<{sceneId:string;label:string;targetSceneId?:string}>|undefined)??[];
    const assets=(item.snapshot.assets as Array<{name:string;dataUrl?:string}>|undefined)??[];
    download(new Blob([interactiveHtml(item.name,scenes,choices,assets)],{type:"text/html;charset=utf-8"}),item.name+".html");
  }
  function unpublish(id:string) { onDataChange(prev=>({...prev,publications:(prev.publications??[]).map(item=>item.id===id?{...item,status:"unpublished" as const}:item)})); }
  return <section className="publishing-studio">
    <header className="publishing-header"><div><span className="eyebrow">АРХИВ · ИЗДАНИЕ · РЕЗЕРВНЫЕ КОПИИ</span><h2>Импорт и публикация</h2><p>Загружай рукописи, собирай версии книги и готовь файлы для читателей.</p></div><label className="publishing-book"><BookOpen size={15}/><select value={targetStory} onChange={e=>setTargetStory(e.target.value)}><option value="">Выбери книгу</option>{data.stories.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label></header>
    <nav className="publishing-tabs">{([["import","Импорт",Upload],["export","Экспорт и backup",Download],["publish","Публикация",Globe]] as const).map(([id,label,Icon])=><button key={id} className={activeTab===id?"active":""} onClick={()=>setActiveTab(id)}><Icon size={15}/>{label}</button>)}</nav>
    {error&&<div className="publishing-error">{error}</div>}
    {activeTab==="import"&&<div className="publishing-panel">
      <div className="publishing-panel-title"><div><h3>Импорт материалов</h3><p>Поддерживаются DOCX, TXT, Markdown, HTML, EPUB, CSV, XLSX, JSON, ZIP и изображения.</p></div></div>
      <input ref={inputRef} type="file" accept=".docx,.txt,.md,.markdown,.html,.htm,.epub,.json,.zip,.csv,.xlsx,.png,.jpg,.jpeg,.webp,.gif,.svg" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void inspectFile(f);e.currentTarget.value="";}}/>
      <button className="publishing-drop" onClick={()=>inputRef.current?.click()}><FileArchive size={28}/><b>{busy?"Читаю файл…":"Выбрать файл или архив"}</b><span>Рукописи, таблицы, изображения или JSON-резервная копия</span><em><Upload size={14}/> Обзор файлов</em></button>
      {preview&&<div className="import-preview"><div className="publishing-panel-title"><div><span className="eyebrow">ПРЕДПРОСМОТР</span><h3>{preview.name}</h3><p>{preview.kind} · {preview.text.length.toLocaleString("ru-RU")} символов</p></div><button className="icon-button" onClick={()=>setPreview(null)}><Trash2 size={15}/></button></div>
        {preview.backup?<><p className="publishing-warning">Это резервная копия: {preview.backup.stories.length} книг, {preview.backup.characters.length} персонажей.</p><label className="publishing-check"><input type="checkbox" checked={replaceBackup} onChange={e=>setReplaceBackup(e.target.checked)}/> Полностью заменить текущие данные (иначе объединить без дубликатов ID)</label></>:preview.kind==="IMAGE"?<p>Изображение будет сохранено в библиотеку текущей книги.</p>:<><div className="import-preview-text">{preview.text.slice(0,1600)}{preview.text.length>1600?"…":""}</div>{preview.importPlan && <div className="import-proposals"><b>{preview.importSource==="local"?"Результат локального разбора":"Предложенная структура"}</b>{preview.importPlan.storyTitle && <span>Книга: {preview.importPlan.storyTitle}</span>}{preview.importPlan.storyDescription && <span>Описание: {preview.importPlan.storyDescription}</span>}{preview.importPlan.storyGenre && <span>Жанр: {preview.importPlan.storyGenre}</span>}{preview.importPlan.originalWork && <span>Оригинал: {preview.importPlan.originalWork.title}</span>}<span>{preview.importPlan.characters.length} персонажей</span><span>{preview.importPlan.entities.length} сущностей / локаций</span><span>{preview.importPlan.scenes.length} сцен</span><span>{preview.importPlan.notes.length} заметок-разделов</span></div>}{importMatchStats&&<div className="import-proposals"><b>Сопоставление с выбранной книгой</b><span>Персонажи: {importMatchStats.characterMatches} обновятся · {importMatchStats.newCharacters} новых</span><span>Сущности: {importMatchStats.entityMatches} совпадений · {importMatchStats.newEntities} новых</span><span>Сцены: {importMatchStats.sceneMatches} совпадений · {importMatchStats.newScenes} новых</span><span>Предыдущие версии изменяемых карточек и сцен попадут в историю.</span></div>}{preview.importPlan?.warnings.map((w,i)=><p className="publishing-warning" key={i}>{w}</p>)}{preview.importSource==="local" && <details><summary>Посмотреть, как распределён исходный текст</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:420,overflow:"auto"}}>{JSON.stringify(preview.importPlan,null,2)}</pre></details>}</>}
        {preview.warnings.map(w => <p className="publishing-warning" key={w}>{w}</p>)}
        {preview.text.trim() ? (
          <div className="import-ai-box">
            {preview.importSource==="local" && <button className="secondary-button" onClick={()=>{const local=parseLocalStructure(preview.text);setPreview(current=>current?{...current,importPlan:local.plan,importSource:"local",aiAnalysis:undefined,warnings:[`Локально распознано разделов: ${local.sections.length}.`,`Классификация: ${local.sections.map(section=>`${section.title} → ${section.kind}`).join(" · ")}`]}:current);}}>Повторить локальный разбор</button>}
            <button className="secondary-button" disabled={aiBusy} onClick={() => void analyzeImport()}>
              <BookOpen size={14} />{aiBusy ? "ИИ распределяет материалы…" : "Дополнительно разобрать с ИИ"}
            </button>
            {aiError && <p className="ai-import-error" role="alert">{aiError}</p>}
            {preview.aiAnalysis ? (
              <div className="import-ai-analysis">
                <b>План импорта — проверь перед сохранением</b>
                <p>{preview.aiAnalysis}</p>
                {preview.importPlan ? (
                  <>
                    <div className="import-proposals">
                      {preview.importPlan.storyTitle && <span>Название книги: {preview.importPlan.storyTitle}</span>}
                      {preview.importPlan.storyDescription && <span>Описание книги: {preview.importPlan.storyDescription}</span>}\n                      {preview.importPlan.storyGenre && <span>Жанр: {preview.importPlan.storyGenre}</span>}
                      {preview.importPlan.originalWork && <span>Оригинал: {preview.importPlan.originalWork.title}</span>}
                      <span>{preview.importPlan.characters.length} персонажей</span>
                      <span>{preview.importPlan.entities.length} сущностей мира</span>
                      <span>{preview.importPlan.relations.length} связей</span>
                      <span>{preview.importPlan.scenes.length} сцен</span>
                      <span>{preview.importPlan.timelineEvents.length} событий</span>
                      <span>{preview.importPlan.knowledgeClaims.length} фактов и секретов</span>
                      <span>{preview.importPlan.notes.length} заметок + исходник</span>
                    </div>
                    {preview.importPlan.originalWork && <p><b>Оригинал внутри мира:</b> {preview.importPlan.originalWork.summary || preview.importPlan.originalWork.plot || "Название извлечено; подробности смотри в полном плане."}</p>}
                    {preview.importPlan.warnings.map((warning,index)=><p className="publishing-warning" key={index}>{warning}</p>)}
                    <details>
                      <summary>Посмотреть полный структурированный разбор</summary>
                      <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:420,overflow:"auto"}}>{JSON.stringify(preview.importPlan, null, 2)}</pre>
                    </details>
                    <details><summary>Список персонажей, которые попадут в книгу ({preview.importPlan.characters.length})</summary><ol>{preview.importPlan.characters.map((character,index)=><li key={character.name+index}>{character.name}{character.biography?.trim()?" — биография заполнена":""}</li>)}</ol></details>
                    <p className="publishing-warning">Ничего не сохранено. При подтверждении новые записи будут добавлены, а совпадающие персонажи, сущности и сцены — обновлены только непустыми полями. Перед изменением карточек и сцен сохраняются предыдущие версии. Авторские заметки, изображения и секреты, отсутствующие в новом разборе, не стираются.</p>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        {!preview.importPlan && <p className="publishing-warning">Локальный разбор не использует ИИ: он опирается только на явные заголовки и маркеры. Проверь результат перед сохранением.</p>}
        {!preview.importPlan && <button className="secondary-button" onClick={() => {if(!targetStory){setError("Сначала выбери книгу.");return;}onDataChange(prev=>({...prev,notes:[...prev.notes,{id:uid(),title:"Исходный материал — "+preview.name,text:preview.text,category:"Исходники импорта",storyId:targetStory,kind:"note",tags:["import","source"]}]}));setPreview(null);}}><FileText size={15}/> Сохранить только исходник заметкой</button>}
        {preview.importPlan && selectedStory && (preview.importPlan.storyTitle || preview.importPlan.storyDescription || preview.importPlan.storyGenre) && <div className="import-metadata-preview">
          <b>Метаданные книги — предпросмотр</b>
          <p>Текущие значения изменятся только после подтверждения импорта. Если поле в исходнике не найдено, существующее значение останется без изменений.</p>
          {preview.importPlan.storyTitle && <p><b>Название:</b> {selectedStory.title} → <strong>{preview.importPlan.storyTitle}</strong></p>}
          {preview.importPlan.storyDescription && <p><b>Описание:</b> {selectedStory.description || "не заполнено"} → <strong>{preview.importPlan.storyDescription}</strong></p>}
          {preview.importPlan.storyGenre && <p><b>Жанр:</b> {selectedStory.genre || "не указан"} → <strong>{preview.importPlan.storyGenre}</strong></p>}
        </div>}
        {preview.importPlan && <><button className="primary-button" disabled={preview.importSource!=="local" && (!preview.importPlan.scenes.length || !preview.importPlan.characters.length)} onClick={() => void confirmImport()}><Check size={15}/> Подтвердить добавление и обновление</button>{preview.importSource!=="local" && (!preview.importPlan.scenes.length || !preview.importPlan.characters.length) && <p className="publishing-warning">Подтверждение недоступно: ИИ не извлёк {(!preview.importPlan.scenes.length && !preview.importPlan.characters.length)?"сцены и персонажей":!preview.importPlan.scenes.length?"сцены":"персонажей"}. Сначала повтори разбор или сохрани исходник отдельно.</p>}</>}
      </div>}
    </div>}
    {storyRevisions.length>0&&<div className="publishing-panel"><div className="publishing-panel-title"><div><b>История изменений книги</b><p>{storyRevisions.length} сохранённых ревизий · перед обновлениями сохраняется прежнее содержимое.</p></div></div><div className="publication-list">{storyRevisions.slice(0,12).map(revision=><article key={revision.id}><div><b>{revision.title}</b><small>{revision.collection==="characters"?"Персонаж":revision.collection==="entities"?"Сущность":"Сцена"} · {new Date(revision.createdAt).toLocaleString("ru-RU")} · {revision.reason??"Сохранённая версия"}</small></div><div className="publication-actions"><button onClick={()=>{const current=(data[revision.collection]??[] as any[]).find((item:any)=>item.id===revision.recordId);if(!current){setError("Запись для восстановления не найдена. Возможно, она была удалена.");return;}const now=new Date().toISOString();const backup={id:uid(),storyId:targetStory,universeId:revision.universeId,collection:revision.collection,recordId:revision.recordId,title:revision.title,snapshot:{...current} as Record<string,unknown>,createdAt:now,reason:"Перед восстановлением предыдущей версии"};onDataChange(prev=>({...prev,[revision.collection]:(prev[revision.collection]??[]).map((item:any)=>item.id===revision.recordId?{...revision.snapshot,id:item.id,storyId:item.storyId,updatedAt:now}:item),revisions:[...(prev.revisions??[]),backup]}));setError("");}}>Восстановить эту версию</button></div></article>)}</div></div>}
    {lastImportUndo && <div className="publishing-panel"><div className="publishing-panel-title"><div><b>Последний импорт: {lastImportUndo.label}</b><p>Можно вернуть книгу к состоянию до этого импорта.</p></div><button className="secondary-button" onClick={()=>{onDataChange(prev=>({...prev,...lastImportUndo.before}));setLastImportUndo(null);setError("");}}>Отменить последний импорт</button></div></div>}
    {activeTab==="export"&&<div className="publishing-panel">
      <div className="publishing-panel-title"><div><h3>Экспорт и резервное копирование</h3><p>Экспортируй целую книгу, отдельные материалы или полный backup студии.</p></div></div>
      <div className="publishing-form-grid"><label>Объём экспорта<select value={exportScope} onChange={e=>setExportScope(e.target.value as typeof exportScope)}><option value="book">Книга целиком (включая ветви и выборы)</option><option value="scenes">Главы и сцены</option><option value="characters">Карточки персонажей</option><option value="knowledge">Энциклопедия</option><option value="timeline">Хронология</option></select></label><label>Формат файла<select value={exportFormat} onChange={e=>setExportFormat(e.target.value)}><option value="docx">DOCX — Word</option><option value="pdf">PDF — через печать браузера</option><option value="epub">EPUB — электронная книга</option><option value="html">HTML — веб-страница</option><option value="md">Markdown</option><option value="json">JSON</option></select></label></div>
      <div className="publishing-actions"><button className="primary-button" disabled={!selectedStory} onClick={()=>exportBook()}><Download size={15}/> Скачать экспорт</button><button className="secondary-button" onClick={()=>download(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),`story-studio-backup-${new Date().toISOString().slice(0,10)}.json`)}><Archive size={15}/> Полный backup студии</button></div>
      <p className="publishing-hint">PDF формируется через системный диалог печати — выбери «Сохранить как PDF». Полный JSON-backup включает все книги, настройки, память, чаты, заметки, историю и публикации. Держи резервные копии отдельно от браузера.</p>
    </div>}
    {activeTab==="publish"&&<div className="publishing-panel">
      <div className="publishing-panel-title"><div><h3>Конструктор публикации</h3><p>Каждая публикация — отдельный неизменяемый снимок выбранной версии книги.</p></div><span className="publishing-count">{publications.length} версий</span></div>
      {!selectedStory?<p>Выбери книгу для подготовки публикации.</p>:<>
        <div className="publishing-form-grid"><label>Название публикации<input value={publishName} onChange={e=>setPublishName(e.target.value)} placeholder={selectedStory.title}/></label><label>Канон или альтернатива<select value={publishUniverse} onChange={e=>setPublishUniverse(e.target.value)}><option value="">Текущие общие материалы</option>{(data.universes??[]).filter(u=>u.storyId===targetStory).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label></div>
        <div className="publishing-checks"><label className="publishing-check"><input type="checkbox" checked={includeTimeline} onChange={e=>setIncludeTimeline(e.target.checked)}/> Включить хронологию</label><label className="publishing-check"><input type="checkbox" checked={includeImages} onChange={e=>setIncludeImages(e.target.checked)}/> Включить иллюстрации</label><label className="publishing-check"><input type="checkbox" checked={rightsConfirmed} onChange={e=>setRightsConfirmed(e.target.checked)}/> Я проверила права на текст и изображения и состав публикации</label></div>
        <div className="publishing-safety"><ShieldCheck size={18}/><div><b>Приватные данные исключаются автоматически</b><p>В снимок входят только сцены со статусом «Готово», связи для читателя и общедоступные поля энциклопедии. Не входят авторские заметки, секреты персонажей, чаты ИИ, память, комментарии, корзина, рабочие гипотезы и черновики. Публикация создаётся как локальный HTML-файл; онлайн-хостинг, парольная защита и аналитика требуют отдельного серверного сервиса.</p></div></div>
        <div className="publishing-stats"><span>{stats.scenes} сцен</span><span>{stats.characters} персонажей</span><span>{stats.entities} сущностей</span><span>{includeTimeline?stats.events:0} событий</span></div>
        <div className="publishing-actions"><button className="secondary-button" onClick={()=>createPublication("draft")}><Plus size={15}/> Сохранить черновик</button><button className="primary-button" onClick={()=>createPublication("published")}><Globe size={15}/> Создать снимок публикации</button></div>
      </>}
      <div className="publication-list">{publications.map(item=><article key={item.id}><div><b>{item.name}</b><small>Версия {item.version} · {new Date(item.createdAt).toLocaleString("ru-RU")} · {item.status==="published"?"Опубликована-снимок":item.status==="draft"?"Черновик":"Снята с публикации"}</small></div><div className="publication-actions"><button onClick={()=>downloadPublication(item)}><Download size={14}/> HTML</button>{item.status==="published"&&<button onClick={()=>unpublish(item.id)}><LockKeyhole size={14}/> Снять</button>}</div></article>)}</div>
    </div>}
  </section>;
}
