import { useCallback, useState } from 'react';

const RECENT_ROOMS_KEY = 'daily_spinner_recent_rooms';
const MAX_RECENT_ROOMS = 8;

export interface RecentRoomItem {
  roomId: string;
  teamName: string;
  visitedAt: number;
}

function readRecentRooms(): RecentRoomItem[] {
  try {
    const raw = localStorage.getItem(RECENT_ROOMS_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as RecentRoomItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function extractRoomCode(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/room\/([A-Za-z0-9_-]+)/);
  if (match?.[1]) {
    return match[1];
  }
  return trimmed.replace(/[^A-Za-z0-9_-]/g, '');
}

export function useRecentRooms() {
  const [recentRooms, setRecentRooms] = useState<RecentRoomItem[]>(() =>
    readRecentRooms(),
  );

  const recordRoomVisit = useCallback((roomId: string, teamName: string) => {
    setRecentRooms((prev) => {
      const filtered = prev.filter((item) => item.roomId !== roomId);
      const next: RecentRoomItem[] = [
        { roomId, teamName, visitedAt: Date.now() },
        ...filtered,
      ].slice(0, MAX_RECENT_ROOMS);
      localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const removeRecentRoom = useCallback((roomId: string) => {
    setRecentRooms((prev) => {
      const next = prev.filter((item) => item.roomId !== roomId);
      localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  return {
    recentRooms,
    recordRoomVisit,
    removeRecentRoom,
  };
}
