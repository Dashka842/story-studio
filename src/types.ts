export type Story = {
  id: string;
  title: string;
  genre: string;
  status: "В разработке" | "Идея" | "Завершена";
  description: string;
  updatedAt: string;
  /** Currently selected canon or alternate universe for this story. */
  activeUniverseId?: string;
  /** Optional per-story model for how changes to the past affect the timeline. */
  timeModel?: "immutablePast" | "mutableFuture" | "branching" | "mixed";
  coverImage?: string;
};
export type Character = {
  id: string;
  name: string;
  role: string;
  storyId: string;
  traits: string;
  notes: string;
  /** Extended profile fields are optional to keep existing browser data compatible. */
  appearance?: string;
  biography?: string;
  goals?: string;
  fears?: string;
  secrets?: string;
  /** Author-defined character attributes; values are stored with the character. */
  customFields?: CustomEntityField[];
  /** Per-character labels and visibility for built-in profile fields. */
  fieldLabels?: Record<string, string>;
  hiddenStandardFields?: string[];
  fieldOrder?: string[];
  fieldTabs?: CharacterFieldTab[];
  fieldTabAssignments?: Record<string, string>;
  avatarImage?: string;
  /** Universe where this character version belongs; missing means legacy canon. */
  universeId?: string;
  /** Canonical character ID when this record is an alternate-universe override. */
  baseCharacterId?: string;
  /** UI-only source record pointer used to edit an override while preserving its canonical identity. */
  sourceRecordId?: string;
  /** Per-character presentation layout; independent from profile data. */
  cardLayout?: { order: string[]; hidden: string[] };
  /** Stable origin ID carried across newly merged canon generations. */
  originRecordId?: string;
};
export type Note = { id: string; title: string; text: string; category: string; storyId: string; kind?: "idea" | "note"; tags?: string[]; linkedEntityIds?: string[]; linkedSceneId?: string; linkedTimelineEventIds?: string[]; dueAt?: string; status?: "open" | "inProgress" | "done"; pinned?: boolean; archivedAt?: string };
export type StudioTask = { id: string; storyId?: string; title: string; description?: string; dueAt?: string; completed: boolean; linkedEntityIds?: string[]; linkedSceneId?: string; createdAt: string; updatedAt: string };
export type ChatMessage = { role: "user" | "assistant"; content: string };
export type AssistantChat = { id: string; title: string; storyId: string; activeSceneId?: string; messages: ChatMessage[]; updatedAt: string };
export type TrashEntry = {
  id: string;
  type: "story" | "character" | "note";
  title: string;
  deletedAt: string;
  payload: Story | Character | Note;
};

/** Extensible domain model. New collections stay optional during migration. */
export type EntityFieldType = "text" | "longText" | "number" | "date" | "datetime" | "select" | "multiSelect" | "entityLink" | "image" | "gallery" | "file" | "boolean" | "repeatable" | "table" | "formula";
export type RuleExpression =
  | { op: "and" | "or"; args: RuleExpression[] }
  | { op: "not"; arg: RuleExpression }
  | { op: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "contains" | "exists"; path: string; value?: unknown }
  | { op: "literal"; value: string | number | boolean };

export type EntityFieldDefinition = {
  id: string; name: string; type: EntityFieldType; required?: boolean;
  options?: string[]; targetEntityTypeId?: string; visibleWhen?: RuleExpression; helpText?: string;
};
export type EntityTypeDefinition = {
  id: string; name: string; storyId?: string; description?: string; icon?: string; schemaVersion: number;
  fields: EntityFieldDefinition[]; createdAt: string; updatedAt: string; archived?: boolean;
};
export type CustomEntityField = {
  id: string; name: string; type: "text" | "longText" | "number" | "date" | "boolean" | "select";
  value: string | number | boolean; options?: string[];
};
export type CharacterFieldTab = { id: string; name: string };

export type CharacterTemplate = { id: string; storyId: string; name: string; description?: string; fields: Array<Pick<CustomEntityField, "id" | "name" | "type" | "options">>; standardFieldLabels?: Record<string, string>; hiddenStandardFields?: string[]; fieldOrder?: string[]; fieldTabs?: CharacterFieldTab[]; fieldTabAssignments?: Record<string, string>; };
export type EntityFieldTemplate = {
  id: string; storyId: string; typeId: string; name: string;
  fields: Array<Pick<CustomEntityField, "id" | "name" | "type" | "options">>;
};
export type KnowledgeEntity = {
  id: string; storyId: string; imageDataUrl?: string; universeId?: string; /** Canonical entity ID when this record overrides an entity in an alternate universe. */ baseEntityId?: string; /** UI-only pointer to the stored override record. */ sourceRecordId?: string; originRecordId?: string; typeId: string; title: string;
  fields: Record<string, unknown>; customFields?: CustomEntityField[]; tags: string[]; createdAt: string; updatedAt: string; archived?: boolean;
};
export type Relation = {
  id: string; storyId: string; universeId?: string; /** Canonical relation ID when this record overrides a relation in an alternate universe. */ baseRelationId?: string; /** UI-only pointer to the stored override record. */ sourceRecordId?: string; originRecordId?: string; hidden?: boolean; fromEntityId: string; toEntityId: string; type: string;
  direction?: "directed" | "undirected"; description?: string; visibility?: "author" | "reader";
  status?: "active" | "strained" | "ended";
  strength?: number;
  tags?: string[];
  notes?: string;
  validFrom?: string;
  validUntil?: string;
  metadata?: Record<string, unknown>;
};
export type Universe = {
  id: string; storyId: string; name: string; kind: "canon" | "alternate";
  parentUniverseId?: string; description?: string; createdAt: string; updatedAt: string; version: number;
};
export type UniverseOverride = {
  id: string; universeId: string; entityId: string; baseVersion: number;
  patch: Record<string, unknown>; conflictStatus?: "clear" | "conflict" | "resolved";
};
export type PlotScene = {
  id: string; storyId: string; universeId?: string; /** Canonical scene this alternate version overrides. */ baseSceneId?: string; originRecordId?: string; title: string; body: string;
  format: "prose" | "script" | "interactive"; order: number; chapter?: string; isEnding?: boolean; graphPosition?: { x: number; y: number };
  status: "draft" | "ready" | "archived"; tags: string[]; createdAt: string; updatedAt: string;
};
export type PlotVariable = {
  id: string; storyId: string; key: string; label: string;
  valueType: "number" | "text" | "boolean"; initialValue: string | number | boolean;
};
export type PlotChoice = {
  id: string; sceneId: string; label: string; targetSceneId?: string;
  conditions: RuleExpression[]; effects: StateEffect[];
};
export type StateEffect = {
  variable: string; operation: "set" | "add" | "subtract" | "toggle" | "append" | "remove";
  value: string | number | boolean;
};
export type TimelineEvent = {
  id: string; storyId: string; universeId?: string; /** Canonical event this alternate version overrides. */ baseEventId?: string; originRecordId?: string; title: string; description?: string;
  calendarId?: string; dateValue?: string; datePrecision?: "exact" | "approximate" | "unknown" | "range";
  calendarDate?: { year: number; month: number; day: number }; endCalendarDate?: { year: number; month: number; day: number };
  endDateValue?: string; participantEntityIds: string[]; locationEntityId?: string;
};
export type CalendarDefinition = {
  id: string; storyId: string; name: string; yearLength?: number;
  monthNames: string[]; monthLengths: number[]; dayNames?: string[];
  hasYearZero?: boolean; epochDescription?: string; epochOffsetDays?: number;
  rules?: { leapYear?: { every: number; month: number; extraDays: number } };
};
export type KnowledgeClaim = {
  id: string; storyId: string; subjectEntityId?: string; claim: string;
  truthStatus: "authorTruth" | "belief" | "false" | "suspected" | "unknown";
  confidence?: number; sourceDescription?: string; validFromEventId?: string;
  validUntilEventId?: string; readerDisclosure?: "hidden" | "hinted" | "revealed";
  universeId?: string; sourceMaterialId?: string; sourceMaterialType?: string;
  acquiredAt?: string; readerDisclosureAt?: string; deceptionByEntityId?: string; notes?: string; updatedAt?: string;
};
export type MemoryEntry = {
  id: string; storyId?: string; chatId?: string; content: string;
  kind: "canonFact" | "authorRule" | "chatMemory" | "workingHypothesis";
  status: "proposed" | "confirmed" | "rejected" | "superseded";
  sourceDescription?: string; entityIds: string[]; universeId?: string;
  createdAt: string; updatedAt: string;
  sourceMaterialId?: string; sourceMaterialType?: string; excludedFromContext?: boolean;
  archivedAt?: string; conflictGroupId?: string; supersedesId?: string; confidence?: number;
};
export type TextComment = {
  id: string; storyId: string; sceneId?: string; anchorText?: string;
  startOffset?: number; endOffset?: number; body: string;
  status: "open" | "resolved" | "rejected"; visibility: "private" | "shared";
  parentId?: string; authorLabel?: string; createdAt: string;
};
export type StudioAsset = { id: string; storyId?: string; name: string; mimeType: string; size: number; dataUrl?: string; textContent?: string; description?: string; tags: string[]; createdAt: string; linkedEntityId?: string; linkedSceneId?: string; };
export type AIActionProposal = { id: string; storyId?: string; chatId?: string; name: string; args: Record<string, unknown>; status: "proposed" | "approved" | "rejected" | "undone"; createdAt: string; reviewedAt?: string; summary: string; targetCollection?: "characters" | "notes" | "memories" | "scenes" | "timelineEvents"; targetId?: string; createdRecordId?: string; beforeSnapshot?: Record<string, unknown>; afterSnapshot?: Record<string, unknown>; };

export type PublicationSnapshot = {
  id: string; storyId: string; universeId?: string; name: string;
  channel: "local" | "hosted" | "external"; status: "draft" | "published" | "unpublished";
  version: number; snapshot: Record<string, unknown>; createdAt: string; publishedAt?: string;
};
export type BetaTest = {
  id: string; storyId: string; publicationId: string; name: string;
  status: "draft" | "active" | "closed"; accessMode: "invite" | "link";
  anonymousFeedback: boolean; collectAnalytics: boolean; createdAt: string;
  expiresAt?: string; spoilerProtection?: boolean; consentText?: string;
};
export type BetaParticipant = {
  id: string; betaTestId: string; displayName?: string;
  role: "reader" | "reviewer" | "tester"; accessStatus: "invited" | "active" | "revoked"; invitedAt?: string;
};
export type BetaFeedback = {
  id: string; betaTestId: string; participantId?: string; sceneId?: string;
  kind: "comment" | "issue" | "rating" | "survey"; body: string; createdAt: string; source?: "author-preview" | "participant";
};
export type LayoutPreset = {
  id: string; storyId?: string; name: string;
  panels: Record<string, { visible: boolean; width?: number; position?: string }>;
};
export type AIWorkflowStep = { id: string; title: string; profileId: string; instruction: string };
export type AIWorkflowDefinition = { id: string; name: string; description: string; steps: AIWorkflowStep[]; createdAt: string; updatedAt: string };
export type AIWorkflowRunStep = { id: string; title: string; profileId: string; status: "pending" | "running" | "completed" | "failed" | "cancelled"; output?: string; error?: string; startedAt?: string; finishedAt?: string };
export type AIWorkflowRun = { id: string; workflowId: string; workflowName: string; goal?: string; storyId?: string; universeId?: string; status: "queued" | "running" | "completed" | "failed" | "cancelled"; steps: AIWorkflowRunStep[]; startedAt: string; finishedAt?: string; error?: string };
export type AutomationRule = {
  id: string; storyId?: string; name: string; enabled: boolean; trigger: RuleExpression;
  actions: Array<{ type: string; targetId?: string; values: Record<string, unknown> }>;
  workflowId?: string; triggerLabel?: string; lastRunAt?: string;
};
export type AuditEntry = {
  id: string; storyId?: string; actor: "author" | "assistant" | "system";
  action: string; targetType?: string; targetId?: string; summary: string; createdAt: string;
};
export type MaterialRevision = {
  id: string; storyId: string; universeId?: string;
  collection: "characters" | "entities" | "relations" | "scenes" | "timelineEvents";
  recordId: string; title: string; snapshot: Record<string, unknown>;
  createdAt: string; reason?: string; checkpoint?: boolean;
};

export type RelationshipMapLayout = {
  storyId: string;
  positions: Record<string, { x: number; y: number }>;
  zoom?: number;
  updatedAt: string;
};

export type AIProfile = { id: string; name: string; description: string; instructions: string; allowedActions: string[]; builtIn?: boolean; };
export type AISettings = {
  mode: "advisor" | "coauthor" | "executor"; profile: string; autoMode: boolean;
  confirmationLevel: "all" | "important" | "critical"; contextMaterialIds: string[];
  includeChatMemory: boolean; protectSpoilers: boolean; profileInstructions?: string; apiEndpoint?: string;
  temperature?: number; maxOutputTokens?: number; requestTimeoutMs?: number; provider?: "auto" | "gemini" | "groq";
  customProfiles?: AIProfile[]; storyOverrides?: Record<string, Partial<AISettings>>;
  favoriteProfiles?: string[]; preferredAgents?: string[];
  quickCommands?: Array<{ id: string; label: string; prompt: string }>;
  compactWorkspace?: boolean;
};

export type StudioData = {
  schemaVersion?: number;
  stories: Story[];
  characters: Character[];
  notes: Note[];
  tasks?: StudioTask[];
  chats: AssistantChat[];
  trash: TrashEntry[];
  entityTypes?: EntityTypeDefinition[];
  entities?: KnowledgeEntity[];
  entityFieldTemplates?: EntityFieldTemplate[];
  characterTemplates?: CharacterTemplate[];
  relations?: Relation[];
  universes?: Universe[];
  universeOverrides?: UniverseOverride[];
  scenes?: PlotScene[];
  choices?: PlotChoice[];
  plotVariables?: PlotVariable[];
  calendars?: CalendarDefinition[];
  timelineEvents?: TimelineEvent[];
  knowledgeClaims?: KnowledgeClaim[];
  memories?: MemoryEntry[];
  assets?: StudioAsset[];
  aiActionHistory?: AIActionProposal[];
  aiSettings?: AISettings;
  comments?: TextComment[];
  publications?: PublicationSnapshot[];
  betaTests?: BetaTest[];
  betaParticipants?: BetaParticipant[];
  betaFeedback?: BetaFeedback[];
  layouts?: LayoutPreset[];
  mapLayouts?: RelationshipMapLayout[];
  automationRules?: AutomationRule[];
  aiWorkflows?: AIWorkflowDefinition[];
  aiWorkflowRuns?: AIWorkflowRun[];
  auditLog?: AuditEntry[];
  revisions?: MaterialRevision[];
};
