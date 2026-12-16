import { FirestoreRoomRepository } from './FirestoreRoomRepository';
import { LocalRoomRepository } from './LocalRoomRepository';
import type { RoomRepository } from './RoomRepository';

let singletonRepository: RoomRepository | null = null;

export function createDefaultRoomRepository(): RoomRepository {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as
    | string
    | undefined;

  if (apiKey && apiKey.trim().length > 0 && projectId && projectId.trim().length > 0) {
    return new FirestoreRoomRepository({
      apiKey: apiKey.trim(),
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as
        | string
        | undefined,
      projectId: projectId.trim(),
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as
        | string
        | undefined,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as
        | string
        | undefined,
      appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
      appCheckSiteKey: import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY as
        | string
        | undefined,
    });
  }

  return new LocalRoomRepository();
}

export function getRoomRepository(): RoomRepository {
  if (!singletonRepository) {
    singletonRepository = createDefaultRoomRepository();
  }
  return singletonRepository;
}
