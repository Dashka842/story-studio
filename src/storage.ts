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

export function loadData(): StudioData {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as StudioData) : initialData;
  } catch {
    return initialData;
  }
}

export function saveData(data: StudioData) {
  localStorage.setItem(KEY, JSON.stringify(data));
}