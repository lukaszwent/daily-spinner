export const PARTICIPANT_COLORS = [
  '#38BDF8', // Sky Blue
  '#34D399', // Emerald
  '#F472B6', // Pink
  '#FBBF24', // Amber
  '#A78BFA', // Violet
  '#FB7185', // Rose
  '#2DD4BF', // Teal
  '#60A5FA', // Blue
  '#FB923C', // Orange
  '#C084FC', // Purple
  '#4ADE80', // Green
  '#22D3EE', // Cyan
] as const;

export function pickNextParticipantColor(usedColors: string[]): string {
  const usedSet = new Set(usedColors.map((c) => c.toUpperCase()));
  for (const color of PARTICIPANT_COLORS) {
    if (!usedSet.has(color.toUpperCase())) {
      return color;
    }
  }
  return PARTICIPANT_COLORS[usedColors.length % PARTICIPANT_COLORS.length]!;
}
