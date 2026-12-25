import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const configuredDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-lat1hp-4bb547e3-1bc0-4ddd-92a1-ff96a74a14ff';
export const db = getFirestore(app, configuredDatabaseId);
export const auth = getAuth(app);

export const SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.acls',
  'https://www.googleapis.com/auth/calendar.acls.readonly',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.calendarlist',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.calendars',
  'https://www.googleapis.com/auth/calendar.calendars.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.events.freebusy',
  'https://www.googleapis.com/auth/calendar.events.owned',
  'https://www.googleapis.com/auth/calendar.events.owned.readonly',
  'https://www.googleapis.com/auth/calendar.events.public.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/calendar.freebusy',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.settings.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
] as const;

export const googleProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  googleProvider.addScope(scope);
}

// Strict in-memory OAuth access token cache (never stored in localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function getCachedGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedGoogleAccessToken(): void {
  cachedAccessToken = null;
}

export function isGoogleAuthInProgress(): boolean {
  return isSigningIn;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup Firestore connectivity check per Firebase integration requirements
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

// Blueprint validation constants synchronized with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DISPLAY_NAME_MAX: 120,
  PHOTO_URL_MAX: 500,
  EMAIL_MAX: 200,
  PINNED_ROUTES_MAX: 25,
  ROUTE_STR_MAX: 120,
  LOCATION_NAME_MAX: 120,
  LOCATION_ADDRESS_MAX: 300,
  PLACE_ID_MAX: 256,
} as const;

export const LOCATION_CATEGORIES = ['CAMPUS', 'CLINIC', 'DEPOT', 'SHUTTLE_STOP'] as const;
export type LocationCategory = (typeof LOCATION_CATEGORIES)[number];

export interface SavedLocationRecord {
  id: string;
  ownerId: string;
  name: string;
  address: string;
  category: LocationCategory;
  lat: number;
  lng: number;
  placeId?: string;
}

export interface UserPreferencesRecord {
  ownerId: string;
  pinnedRoutes: string[];
  darkMode: boolean;
}

function clampStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function assertValidId(id: string): string {
  const clean = id.trim();
  if (!clean || clean.length > BLUEPRINT_LIMITS.ID_MAX || !BLUEPRINT_LIMITS.ID_PATTERN.test(clean)) {
    throw new Error('Invalid Firestore document ID.');
  }
  return clean;
}

export async function signInWithGoogle(): Promise<User> {
  isSigningIn = true;
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
    cachedAccessToken = oauthCred?.accessToken ?? null;
    return cred.user;
  } finally {
    isSigningIn = false;
  }
}

export async function signOutFirebase(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

export async function syncUserProfileToFirestore(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const uid = assertValidId(user.uid);
  const displayName = clampStr(user.displayName || user.email?.split('@')[0] || 'HMS Staff', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
  const photoUrl = user.photoURL ? clampStr(user.photoURL, BLUEPRINT_LIMITS.PHOTO_URL_MAX) : undefined;
  const publicPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;

  try {
    const existingPublic = await getDoc(doc(db, 'users', uid));
    const publicPayload: Record<string, unknown> = {
      uid,
      displayName,
      ...(photoUrl ? { photoUrl } : {}),
      updatedAt: serverTimestamp(),
      ...(existingPublic.exists() ? {} : { createdAt: serverTimestamp() }),
    };
    await setDoc(doc(db, 'users', uid), publicPayload, { merge: existingPublic.exists() });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  if (user.email) {
    try {
      const existingPrivate = await getDoc(doc(db, 'users', uid, 'private', 'info'));
      const privatePayload: Record<string, unknown> = {
        uid,
        email: clampStr(user.email, BLUEPRINT_LIMITS.EMAIL_MAX),
        updatedAt: serverTimestamp(),
        ...(existingPrivate.exists() ? {} : { createdAt: serverTimestamp() }),
      };
      await setDoc(doc(db, 'users', uid, 'private', 'info'), privatePayload, {
        merge: existingPrivate.exists(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }
}

export async function loadUserPreferences(uid: string): Promise<UserPreferencesRecord | null> {
  const cleanUid = assertValidId(uid);
  const path = `user_preferences/${cleanUid}`;
  try {
    const snap = await getDoc(doc(db, 'user_preferences', cleanUid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      ownerId: String(data.ownerId ?? cleanUid),
      pinnedRoutes: Array.isArray(data.pinnedRoutes)
        ? data.pinnedRoutes.filter((r): r is string => typeof r === 'string').slice(0, BLUEPRINT_LIMITS.PINNED_ROUTES_MAX)
        : [],
      darkMode: Boolean(data.darkMode),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferences(
  uid: string,
  prefs: { pinnedRoutes: string[]; darkMode: boolean },
): Promise<void> {
  const cleanUid = assertValidId(uid);
  const path = `user_preferences/${cleanUid}`;
  const cleanRoutes = prefs.pinnedRoutes
    .map((r) => clampStr(r, BLUEPRINT_LIMITS.ROUTE_STR_MAX))
    .filter(Boolean)
    .slice(0, BLUEPRINT_LIMITS.PINNED_ROUTES_MAX);

  try {
    const existing = await getDoc(doc(db, 'user_preferences', cleanUid));
    await setDoc(
      doc(db, 'user_preferences', cleanUid),
      {
        ownerId: cleanUid,
        pinnedRoutes: cleanRoutes,
        darkMode: Boolean(prefs.darkMode),
        updatedAt: serverTimestamp(),
        ...(existing.exists() ? {} : { createdAt: serverTimestamp() }),
      },
      { merge: existing.exists() },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listSavedLocations(uid: string): Promise<SavedLocationRecord[]> {
  const cleanUid = assertValidId(uid);
  const path = 'saved_locations';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', cleanUid),
      orderBy('name', 'asc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId ?? cleanUid),
        name: String(data.name ?? ''),
        address: String(data.address ?? ''),
        category: LOCATION_CATEGORIES.includes(data.category) ? data.category : 'CLINIC',
        lat: Number(data.lat ?? 0),
        lng: Number(data.lng ?? 0),
        placeId: typeof data.placeId === 'string' ? data.placeId : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSavedLocation(
  uid: string,
  input: {
    name: string;
    address: string;
    category: LocationCategory;
    lat: number;
    lng: number;
    placeId?: string;
  },
): Promise<SavedLocationRecord> {
  const cleanUid = assertValidId(uid);
  const id = assertValidId(`loc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`);
  const name = clampStr(input.name, BLUEPRINT_LIMITS.LOCATION_NAME_MAX);
  const address = clampStr(input.address, BLUEPRINT_LIMITS.LOCATION_ADDRESS_MAX);
  if (!name || !address) {
    throw new Error('Location name and address are required.');
  }
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new Error('Valid latitude and longitude coordinates are required.');
  }
  const category: LocationCategory = LOCATION_CATEGORIES.includes(input.category) ? input.category : 'CLINIC';
  const placeId = input.placeId ? clampStr(input.placeId, BLUEPRINT_LIMITS.PLACE_ID_MAX) : undefined;
  const path = `saved_locations/${id}`;

  try {
    await setDoc(doc(db, 'saved_locations', id), {
      ownerId: cleanUid,
      name,
      address,
      category,
      lat,
      lng,
      ...(placeId ? { placeId } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: cleanUid, name, address, category, lat, lng, placeId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSavedLocation(locationId: string): Promise<void> {
  const cleanId = assertValidId(locationId);
  const path = `saved_locations/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'saved_locations', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
