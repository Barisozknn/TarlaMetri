import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function getFirebaseConfig(): FirebaseConfig | null {
  const apiKey = (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined)?.trim();
  const authDomain = (
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined
  )?.trim();
  const projectId = (
    import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined
  )?.trim();
  const storageBucket = (
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined
  )?.trim();
  const messagingSenderId = (
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined
  )?.trim();
  const appId = (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined)?.trim();

  if (!apiKey || !authDomain || !projectId || !appId) return null;
  if (
    apiKey.includes('BURAYA_') ||
    projectId.includes('PROJE-ID') ||
    appId.includes('BURAYA_')
  ) {
    return null;
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket: storageBucket || undefined,
    messagingSenderId: messagingSenderId || undefined,
    appId,
  };
}

export function isFirebaseConfigured(): boolean {
  return getFirebaseConfig() !== null;
}

export function getFirebaseServices(): {
  app: FirebaseApp;
  auth: Auth;
  firestore: Firestore;
} | null {
  const config = getFirebaseConfig();
  if (!config) return null;

  if (!cachedApp) {
    const existing = getApps();
    cachedApp = existing.length > 0 ? existing[0] : initializeApp(config);
    cachedAuth = getAuth(cachedApp);
    try {
      // Çevrimdışı kalıcılık zaten Dexie (TarlaMetriDB) tarafından yönetildiği için Firestore SDK
      // bellek içi önbellek kullanır; böylece çıkış/hesap silme sonrası ikinci bir IndexedDB kalıntısı kalmaz.
      cachedDb = initializeFirestore(cachedApp, {
        localCache: memoryLocalCache(),
      });
    } catch {
      // HMR yeniden başlatmada mevcut örneğe düş
      cachedDb = getFirestore(cachedApp);
    }
  }

  return {
    app: cachedApp,
    auth: cachedAuth!,
    firestore: cachedDb!,
  };
}
