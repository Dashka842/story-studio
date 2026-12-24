export type Story = {
  id: string;
  title: string;
  genre: string;
  status: "В разработке" | "Идея" | "Завершена";
  description: string;
  updatedAt: string;
};
export type Character = { id: string; name: string; role: string; storyId: string; traits: string; notes: string };
export type Note = { id: string; title: string; text: string; category: string; storyId: string; kind?: "idea" | "note" };
export type ChatMessage = { role: "user" | "assistant"; content: string };
export type AssistantChat = { id: string; title: string; storyId: string; messages: ChatMessage[]; updatedAt: string };
export type TrashEntry = {
  id: string;
  type: "story" | "character" | "note";
  title: string;
  deletedAt: string;
  payload: Story | Character | Note;
};
export type StudioData = {
  stories: Story[];
  characters: Character[];
  notes: Note[];
  chats: AssistantChat[];
  trash: TrashEntry[];
};