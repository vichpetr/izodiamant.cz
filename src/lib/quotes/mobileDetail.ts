import type { TimelineItem } from './timeline';

export function conversationPreview(timeline: readonly TimelineItem[]) {
  const messages = timeline.filter((item) => item.message);
  const recent = messages.slice(-2);
  return {
    recent,
    count: messages.length,
    lastAt: messages.at(-1)?.at ?? null,
    hasMore: timeline.length > recent.length,
  };
}

export function messageCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'zpráva' : count >= 2 && count <= 4 ? 'zprávy' : 'zpráv'}`;
}
