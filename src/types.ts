export type Story = {
  id: string;
  title: string;
  genre: string;
  status: "В разработке" | "Идея" | "Завершена";
  description: string;
  updatedAt: string;
};

export type Character = {
  id: string;
  name: string;
  role: string;
  storyId: string;
  traits: string;
  notes: string;
};

export type Note = {
  id: string;
  title: string;
  text: string;
  category: string;
  storyId: string;
};

export type StudioData = {
  stories: Story[];
  characters: Character[];
  notes: Note[];
};