import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  clearCachedGoogleAccessToken,
  getCachedGoogleAccessToken,
  isGoogleAuthInProgress,
  loadUserPreferences,
  saveUserPreferences,
  signInWithGoogle as firebaseSignInWithGoogle,
  signOutFirebase as firebaseSignOut,
  syncUserProfileToFirestore,
} from '../../lib/firebase';
import { useFavoritesStore } from '../../store/favorites.store';
import { useUiStore } from '../../store/ui.store';

interface FirebaseContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  signingIn: boolean;
  syncingPrefs: boolean;
  workspaceAccessToken: string | null;
  signInWithGoogle: () => Promise<User>;
  signOutFirebase: () => Promise<void>;
  syncWorkspaceToCloud: () => Promise<void>;
  invalidateWorkspaceToken: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [syncingPrefs, setSyncingPrefs] = useState(false);
  const [workspaceAccessToken, setWorkspaceAccessToken] = useState<string | null>(() =>
    getCachedGoogleAccessToken(),
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (user) {
        const cached = getCachedGoogleAccessToken();
        if (cached) {
          setWorkspaceAccessToken(cached);
        } else if (!isGoogleAuthInProgress()) {
          clearCachedGoogleAccessToken();
          setWorkspaceAccessToken(null);
        }
      } else {
        clearCachedGoogleAccessToken();
        setWorkspaceAccessToken(null);
      }

      if (user && user.emailVerified) {
        void (async () => {
          try {
            await syncUserProfileToFirestore(user);
            const prefs = await loadUserPreferences(user.uid);
            if (prefs) {
              if (prefs.pinnedRoutes.length > 0) {
                localStorage.setItem('evercare_pinned_routes_v1', JSON.stringify(prefs.pinnedRoutes));
                useFavoritesStore.setState({ pinned: prefs.pinnedRoutes });
              }
              localStorage.setItem('hms_dark', String(prefs.darkMode));
              document.documentElement.classList.toggle('dark', prefs.darkMode);
              useUiStore.setState({ darkMode: prefs.darkMode });
            }
          } catch {
            // Structured error already logged via handleFirestoreError
          }
        })();
      }
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    try {
      const user = await firebaseSignInWithGoogle();
      setWorkspaceAccessToken(getCachedGoogleAccessToken());
      return user;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutFirebase = useCallback(async () => {
    clearCachedGoogleAccessToken();
    setWorkspaceAccessToken(null);
    await firebaseSignOut();
  }, []);

  const invalidateWorkspaceToken = useCallback(() => {
    clearCachedGoogleAccessToken();
    setWorkspaceAccessToken(null);
  }, []);

  const syncWorkspaceToCloud = useCallback(async () => {
    if (!firebaseUser) return;
    setSyncingPrefs(true);
    try {
      const pinnedRoutes = useFavoritesStore.getState().pinned;
      const darkMode = useUiStore.getState().darkMode;
      await saveUserPreferences(firebaseUser.uid, { pinnedRoutes, darkMode });
    } finally {
      setSyncingPrefs(false);
    }
  }, [firebaseUser]);

  return (
    <FirebaseContext.Provider
      value={{
        firebaseUser,
        authReady,
        signingIn,
        syncingPrefs,
        workspaceAccessToken,
        signInWithGoogle,
        signOutFirebase,
        syncWorkspaceToCloud,
        invalidateWorkspaceToken,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}
