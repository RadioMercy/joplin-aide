const titleIcons: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(?:software|programming|coding|web development|app development|developer|node\s*js|javascript|typescript|python|git|github|devops)\b/i, '🛠️'],
  [/\b(?:artificial intelligence|machine learning|ai|llms?)\b/i, '🤖'],
  [/\b(?:recipes?|cooking|baking|meal plans?)\b/i, '🍳'],
  [/\b(?:accounting|bookkeeping|finance|budgets?|tax(?:es)?|investments?)\b/i, '💰'],
  [/\b(?:travel|trips?|vacations?|itinerar(?:y|ies))\b/i, '✈️'],
  [/\b(?:health|medical|fitness|workouts?)\b/i, '❤️'],
  [/\b(?:books?|reading|literature|library)\b/i, '📚'],
  [/\b(?:learning|training|education|courses?|school|university|study)\b/i, '🎓'],
  [/\b(?:research|reference|documentation)\b/i, '🔎'],
  [/\b(?:music|songs?|playlists?)\b/i, '🎵'],
  [/\b(?:photos?|photography|pictures?)\b/i, '📷'],
  [/\b(?:amateur radio|ham radio|radio)\b/i, '📻'],
  [/\b(?:home|household|family)\b/i, '🏠'],
  [/\b(?:work|career|jobs?|business|meetings?)\b/i, '💼'],
  [/\bprojects?\b/i, '📋'],
  [/\b(?:archive|archives|backup|backups)\b/i, '🗃️'],
];

export function serializeNotebookEmoji(emoji: string): string {
  // Joplin's FolderIconType.Emoji is 1.
  return JSON.stringify({ type: 1, emoji, dataUrl: '', name: '' });
}

export function automaticNotebookIcon(title: string): string {
  const normalizedTitle = title.normalize('NFKD').replace(/\p{Mark}/gu, '').replace(/[^\p{Letter}\p{Number}]+/gu, ' ');
  const match = titleIcons.find(([pattern]) => pattern.test(normalizedTitle));
  return serializeNotebookEmoji(match?.[1] ?? '📁');
}

interface NewNotebook {
  id: string;
  created_time: number;
}

interface NotebookIconSource {
  enabled(): Promise<boolean>;
  recentNotebooks(page: number): Promise<{ items: NewNotebook[]; has_more: boolean }>;
  getNotebook(id: string): Promise<{ title: string; icon?: string }>;
  saveIcon(id: string, icon: string): Promise<unknown>;
}

export function createNotebookIconScanner(source: NotebookIconSource, startedAt: number, now = Date.now) {
  const handled = new Set<string>();
  let eligibleSince = startedAt;

  async function scan(): Promise<void> {
    if (!await source.enabled()) {
      eligibleSince = now();
      handled.clear();
      return;
    }

    let page = 1;
    let hasMore = true;
    while (hasMore) {
      const result = await source.recentNotebooks(page++);
      for (const notebook of result.items) {
        if (notebook.created_time <= eligibleSince) return;
        if (handled.has(notebook.id)) continue;
        try {
          if (!await source.enabled()) return;
          // Read the current title and icon in case either changed after listing.
          const current = await source.getNotebook(notebook.id);
          if (!current.icon && !handled.has(notebook.id)) {
            await source.saveIcon(notebook.id, automaticNotebookIcon(current.title));
          }
          handled.add(notebook.id);
        } catch (error) {
          // An unsuccessful write can be retried next pass without skipping later notebooks.
          console.warn('Joplin Aide: could not assign a new notebook icon', error);
        }
      }
      hasMore = result.has_more && result.items.length > 0;
    }
  }

  return { scan, markHandled: (id: string) => { handled.add(id); } };
}
