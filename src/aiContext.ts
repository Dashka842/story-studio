import type { StudioData } from "./types";

export type ContextMaterial = { id: string; type: string; title: string; text: string; universeId?: string };

export function collectContextMaterials(data: StudioData, storyId: string, universeId?: string): ContextMaterial[] {
  const activeUniverse = (data.universes ?? []).find(item => item.id === universeId && item.storyId === storyId);
  const universeIds = new Set([universeId, activeUniverse?.parentUniverseId].filter((id): id is string => Boolean(id)));
  const inUniverse = (item: { universeId?: string }) => !universeId || !item.universeId || universeIds.has(item.universeId);
  const inheritedOverride = (item: { id: string; universeId?: string }, overrides: Array<{ universeId?: string; baseId?: string }>) =>
    activeUniverse?.kind === "alternate" && item.universeId !== universeId && overrides.some(override => override.universeId === universeId && override.baseId === item.id);
  return [
    ...data.characters.filter(x => x.storyId === storyId && inUniverse(x) && !inheritedOverride(x, data.characters.map(item => ({ universeId: item.universeId, baseId: item.baseCharacterId })))).map(x => ({ id:x.id,type:"Персонаж",title:x.name,text:[x.role,x.traits,x.notes,x.appearance,x.biography,x.goals,x.fears,x.secrets].filter(Boolean).join(" ") })),
    ...data.notes.filter(x => x.storyId === storyId).map(x => ({ id:x.id,type:x.kind === "idea" ? "Идея" : "Заметка",title:x.title,text:[x.category,x.text].filter(Boolean).join(" ") })),
    ...(data.entities ?? []).filter(x => x.storyId === storyId && !x.archived && inUniverse(x) && !inheritedOverride(x, (data.entities ?? []).map(item => ({ universeId: item.universeId, baseId: item.baseEntityId })))).map(x => ({ id:x.id,type:"Энциклопедия",title:x.title,text:JSON.stringify(x.fields) })),
    ...(data.scenes ?? []).filter(x => x.storyId === storyId && inUniverse(x) && !inheritedOverride(x, (data.scenes ?? []).map(item => ({ universeId: item.universeId, baseId: item.baseSceneId })))).map(x => ({ id:x.id,type:"Сцена",title:x.title,text:[x.chapter,x.body,x.tags.join(" ")].filter(Boolean).join(" ") })),
    ...(data.timelineEvents ?? []).filter(x => x.storyId === storyId && inUniverse(x) && !inheritedOverride(x, (data.timelineEvents ?? []).map(item => ({ universeId: item.universeId, baseId: item.baseEventId })))).map(x => ({ id:x.id,type:"Событие",title:x.title,text:[x.description,x.dateValue].filter(Boolean).join(" ") })),
    ...(data.relations ?? []).filter(x => x.storyId === storyId && inUniverse(x) && !inheritedOverride(x, (data.relations ?? []).map(item => ({ universeId: item.universeId, baseId: item.baseRelationId })))).map(x => ({ id:x.id,type:"Связь",title:x.type,text:[x.description,x.notes,x.fromEntityId,x.toEntityId].filter(Boolean).join(" ") })),
    ...(data.memories ?? []).filter(x => x.storyId === storyId && x.status === "confirmed" && !x.excludedFromContext && !x.archivedAt && x.kind !== "chatMemory" && inUniverse(x)).map(x => ({ id:x.id,type:"Память",title:x.kind,text:x.content })),
    ...(data.assets ?? []).filter(x => x.storyId === storyId && !x.dataUrl).map(x => ({ id:x.id,type:"Файл",title:x.name,text:[x.description,x.textContent].filter(Boolean).join(" ") })),
  ];
}

export function scoreContextMaterial(material: ContextMaterial, query: string): number {
  const terms = query.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 2);
  if (!terms.length) return 0;
  const title = material.title.toLocaleLowerCase();
  const text = material.text.toLocaleLowerCase();
  return terms.reduce((score, term) => score + (title.includes(term) ? 5 : 0) + (text.includes(term) ? 1 : 0), 0);
}

export function selectContextMaterials(materials: ContextMaterial[], query: string, selectedIds: string[], limit = 24): ContextMaterial[] {
  const selected = new Set(selectedIds);
  const ranked = materials.map(item => ({ item, score: scoreContextMaterial(item, query), selected: selected.has(item.id) }));
  if (selected.size) return ranked.filter(x => x.selected).sort((a,b) => b.score-a.score).map(x => x.item).slice(0, limit);
  if (!query.trim()) return materials.slice(0, limit);
  const matches = ranked.filter(x => x.score > 0).sort((a,b) => b.score-a.score).slice(0,limit).map(x => x.item);
  return matches.length ? matches : materials.slice(0, limit);
}
