import { useState } from "react";
import { Bot, Send, Sparkles, User, RotateCcw, AlertCircle } from "lucide-react";
import type { StudioData } from "./types";

type ChatMessage = { role: "user" | "assistant"; content: string };

const starters = [
  "Помоги придумать сильный конфликт для моей истории",
  "Проведи психологический разбор персонажа",
  "Предложи неожиданный сюжетный поворот",
  "Помоги написать эмоциональную сцену",
];

export default function Assistant({ data }: { data: StudioData }) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: "Привет! Я твой творческий помощник. Могу помочь с сюжетом, персонажами, диалогами, атмосферой и редактурой. Я также могу учитывать материалы твоей студии, которые ты добавляешь в контекст запроса.",
    },
  ]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function sendMessage(text = draft) {
    const prompt = text.trim();
    if (!prompt || busy) return;
    const next = [...messages, { role: "user" as const, content: prompt }];
    setMessages(next);
    setDraft("");
    setError("");
    setBusy(true);

    const studioContext = {
      stories: data.stories.map(({ title, genre, status, description }) => ({ title, genre, status, description })),
      characters: data.characters.map(({ name, role, traits, notes, storyId }) => ({
        name, role, traits, notes,
        story: data.stories.find((story) => story.id === storyId)?.title ?? "Без истории",
      })),
      notes: data.notes.map(({ title, text, category, storyId }) => ({
        title, text, category,
        story: data.stories.find((story) => story.id === storyId)?.title ?? "Общая заметка",
      })),
    };

    try {
      const response = await fetch("/.netlify/functions/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next.slice(-16).map(({ role, content }) => ({ role, content })),
          studioContext,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || "Не удалось получить ответ. Попробуй ещё раз.");
      }
      if (typeof payload.reply !== "string" || !payload.reply.trim()) {
        throw new Error("Помощник вернул пустой ответ. Попробуй переформулировать запрос.");
      }
      setMessages((current) => [...current, { role: "assistant", content: payload.reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Неизвестная ошибка соединения.");
    } finally {
      setBusy(false);
    }
  }

  function resetChat() {
    setMessages([{ role: "assistant", content: "Начнём новый разговор! Что будем придумывать?" }]);
    setError("");
  }

  return (
    <section className="assistant-page">
      <div className="assistant-heading">
        <div>
          <div className="eyebrow">ТВОЙ ТВОРЧЕСКИЙ СОАВТОР</div>
          <h1>ИИ-помощник</h1>
          <p>Обсуждай идеи, развивай персонажей и находи неожиданные повороты.</p>
        </div>
        <button className="secondary-button assistant-reset" onClick={resetChat} disabled={busy}>
          <RotateCcw size={14} /> Новый диалог
        </button>
      </div>

      <div className="assistant-workspace">
        <div className="assistant-chat">
          <div className="assistant-chat-top">
            <div className="assistant-avatar"><Sparkles size={17} /></div>
            <div><b>Story Studio AI</b><span><i /> Gemini · творческий режим</span></div>
          </div>

          <div className="assistant-messages" aria-live="polite">
            {messages.map((message, index) => (
              <div className={`assistant-message ${message.role === "user" ? "from-user" : "from-ai"}`} key={index}>
                <div className="message-avatar">{message.role === "user" ? <User size={15} /> : <Bot size={16} />}</div>
                <div className="message-bubble">
                  <span>{message.role === "user" ? "Ты" : "Помощник"}</span>
                  <p>{message.content}</p>
                </div>
              </div>
            ))}
            {busy && <div className="assistant-message from-ai"><div className="message-avatar"><Bot size={16}/></div><div className="message-bubble"><span>Помощник</span><p className="typing-dots">Думаю над ответом…</p></div></div>}
          </div>

          {error && <div className="assistant-error"><AlertCircle size={16}/><span>{error}</span></div>}

          <form className="assistant-composer" onSubmit={(event) => { event.preventDefault(); void sendMessage(); }}>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }}
              placeholder="Напиши, над чем будем работать…"
              rows={2}
              disabled={busy}
            />
            <div className="composer-footer">
              <span>Enter — отправить · Shift + Enter — новая строка</span>
              <button className="primary-button" type="submit" disabled={busy || !draft.trim()}>
                <Send size={14}/> Отправить
              </button>
            </div>
          </form>
        </div>

        <aside className="assistant-side">
          <div className="assistant-side-card">
            <div className="assistant-side-icon"><Sparkles size={17}/></div>
            <h3>Чем я могу помочь?</h3>
            <p>Выбери направление, чтобы начать разговор.</p>
            <div className="assistant-starters">
              {starters.map((starter) => <button key={starter} onClick={() => void sendMessage(starter)} disabled={busy}>{starter}<span>↗</span></button>)}
            </div>
          </div>
          <div className="assistant-context-card">
            <b>Контекст твоей студии</b>
            <p>Помощник получает краткую информацию о материалах и может опираться на них в ответах.</p>
            <div><span>Истории</span><strong>{data.stories.length}</strong></div>
            <div><span>Персонажи</span><strong>{data.characters.length}</strong></div>
            <div><span>Заметки</span><strong>{data.notes.length}</strong></div>
          </div>
        </aside>
      </div>
    </section>
  );
}
