import type { StudioData } from "./types";

const KEY = "story-studio-data-v1";

export const initialData: StudioData = {
  stories: [
    {
      id: "story-demo",
      title: "Вторая жизнь злодейки",
      genre: "Романтическое фэнтези",
      status: "В разработке",
      description: "Героиня попадает в тело персонажа, которому по оригинальному сюжету суждено погибнуть. После первой смерти история начинается заново — но мир уже изменился.",
      updatedAt: "Сегодня"
    },
    {
      id: "story-idea",
      title: "Город за туманом",
      genre: "Мистика",
      status: "Идея",
      description: "Город, который появляется на картах только в определённые ночи.",
      updatedAt: "Недавно"
    }
  ],
  characters: [
    {
      id: "char-alex",
      name: "Александр Вейр",
      role: "Наследник престола",
      storyId: "story-demo",
      traits: "Сдержанный, наблюдательный, недоверчивый",
      notes: "Боится оказаться пешкой в чужой игре. Скрывает, что знает о грядущей катастрофе."
    },
    {
      id: "char-maria",
      name: "Мария Эстель",
      role: "Подруга героини",
      storyId: "story-demo",
      traits: "Общительная, проницательная, самолюбивая",
      notes: "Её настоящие мотивы пока не определены."
    }
  ],
  notes: [
    {
      id: "note-loop",
      title: "Правила повторной жизни",
      text: "После смерти героиня возвращается к началу истории. Часть памяти сохраняется, но мир может реагировать на изменения иначе.",
      category: "Механика",
      storyId: "story-demo"
    },
    {
      id: "note-video",
      title: "Вступительный ролик",
      text: "Показать короткую версию оригинального сюжета до того, как героиня попадёт в историю.",
      category: "Сцена",
      storyId: "story-demo"
    }
  ]
};

function isStudioData(value: unknown): value is StudioData {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return Array.isArray(candidate.stories) &&
    Array.isArray(candidate.characters) &&
    Array.isArray(candidate.notes);
}

export function loadData(): StudioData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return initialData;
    const parsed: unknown = JSON.parse(raw);
    return isStudioData(parsed) ? parsed : initialData;
  } catch {
    return initialData;
  }
}

export function saveData(data: StudioData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (error) {
    console.warn("Story Studio: не удалось сохранить данные в этом браузере.", error);
  }
}
