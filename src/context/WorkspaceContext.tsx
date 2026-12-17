import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, logOut as firebaseLogOut } from '../lib/firebase';
import {
  ensureUserProfile,
  listUserFactories,
  loadFactoryWorkspace,
  updateUserProfile,
  type FactoryWorkspaceData,
} from '../services/erpService';
import {
  clearLocalSession,
  getActiveLocalSession,
  loginLocalAccount,
  registerLocalAccount,
  startDemoAccountSession,
  type AppSessionUser,
} from '../services/localAuthAndStore';
import type { Factory, UserProfile } from '../types/erp';
import { useAppStore } from '../store/useAppStore';

const EMPTY_DATA: FactoryWorkspaceData = {
  members: [],
  items: [],
  suppliers: [],
  requisitions: [],
  rfqs: [],
  purchaseOrders: [],
  shipments: [],
  customs: [],
  payments: [],
  warehouses: [],
  receipts: [],
  tasks: [],
  documents: [],
  notifications: [],
  approvals: [],
  auditLogs: [],
};

interface WorkspaceContextValue {
  authReady: boolean;
  user: AppSessionUser | null;
  profile: UserProfile | null;
  factories: Factory[];
  activeFactory: Factory | null;
  data: FactoryWorkspaceData;
  loadingWorkspace: boolean;
  showOnboarding: boolean;
  setShowOnboarding: (open: boolean) => void;
  refreshAll: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  switchFactory: (factoryId: string) => Promise<void>;
  signInLocal: (email: string, password: string) => Promise<void>;
  signUpLocal: (fullName: string, email: string, password: string) => Promise<void>;
  enterDemoAccount: (reset?: boolean) => Promise<void>;
  signOutAll: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AppSessionUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [factories, setFactories] = useState<Factory[]>([]);
  const [data, setData] = useState<FactoryWorkspaceData>(EMPTY_DATA);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const activeFactoryId = useAppStore((s) => s.activeFactoryId);
  const setActiveFactoryId = useAppStore((s) => s.setActiveFactoryId);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const setTheme = useAppStore((s) => s.setTheme);

  const activeFactory = factories.find((f) => f.id === activeFactoryId) || factories[0] || null;

  const bootstrapForSession = useCallback(
    async (sessionUser: AppSessionUser) => {
      setLoadingWorkspace(true);
      try {
        const [prof, facs] = await Promise.all([
          ensureUserProfile(),
          listUserFactories(sessionUser.uid),
        ]);
        setProfile(prof);
        setFactories(facs);

        if (prof) {
          if (prof.language === 'ar' || prof.language === 'en') {
            setLanguage(prof.language);
          }
          if (prof.theme === 'light' || prof.theme === 'dark' || prof.theme === 'system') {
            setTheme(prof.theme);
          }
        }

        if (facs.length === 0) {
          setActiveFactoryId(null);
          setShowOnboarding(true);
          setData(EMPTY_DATA);
        } else {
          const preferred =
            facs.find((f) => f.id === activeFactoryId)?.id ||
            facs.find((f) => f.id === prof?.activeFactoryId)?.id ||
            facs[0].id;
          setActiveFactoryId(preferred);
          setShowOnboarding(false);
          const ws = await loadFactoryWorkspace(preferred);
          setData(ws);
        }
      } catch (err) {
        console.error('Failed to bootstrap factory workspace:', err);
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [activeFactoryId, setActiveFactoryId, setLanguage, setTheme],
  );

  const refreshWorkspace = useCallback(async () => {
    const fid = activeFactory?.id;
    if (!fid) {
      setData(EMPTY_DATA);
      return;
    }
    setLoadingWorkspace(true);
    try {
      const ws = await loadFactoryWorkspace(fid);
      setData(ws);
    } catch (err) {
      console.error('Failed to load workspace:', err);
    } finally {
      setLoadingWorkspace(false);
    }
  }, [activeFactory?.id]);

  const refreshAll = useCallback(async () => {
    const localSess = getActiveLocalSession();
    if (localSess) {
      await bootstrapForSession(localSess);
      return;
    }
    if (!auth.currentUser) return;
    await bootstrapForSession({
      uid: auth.currentUser.uid,
      displayName: auth.currentUser.displayName,
      email: auth.currentUser.email,
      photoURL: auth.currentUser.photoURL,
      authMode: 'google',
    });
  }, [bootstrapForSession]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        clearLocalSession();
        const sessionUser: AppSessionUser = {
          uid: fbUser.uid,
          displayName: fbUser.displayName,
          email: fbUser.email,
          photoURL: fbUser.photoURL,
          authMode: 'google',
        };
        setUser(sessionUser);
        setAuthReady(true);
        await bootstrapForSession(sessionUser);
        return;
      }

      // Check persisted Local or Demo session when no Google user is active
      const localSess = getActiveLocalSession();
      if (localSess) {
        setUser(localSess);
        setAuthReady(true);
        await bootstrapForSession(localSess);
        return;
      }

      setUser(null);
      setProfile(null);
      setFactories([]);
      setData(EMPTY_DATA);
      setShowOnboarding(false);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const signInLocal = useCallback(
    async (email: string, password: string) => {
      const session = await loginLocalAccount(email, password);
      setUser(session);
      setAuthReady(true);
      await bootstrapForSession(session);
    },
    [bootstrapForSession],
  );

  const signUpLocal = useCallback(
    async (fullName: string, email: string, password: string) => {
      const session = await registerLocalAccount(fullName, email, password);
      setUser(session);
      setAuthReady(true);
      await bootstrapForSession(session);
    },
    [bootstrapForSession],
  );

  const enterDemoAccount = useCallback(
    async (reset = false) => {
      const session = startDemoAccountSession(reset);
      setUser(session);
      setAuthReady(true);
      await bootstrapForSession(session);
    },
    [bootstrapForSession],
  );

  const signOutAll = useCallback(async () => {
    clearLocalSession();
    try {
      if (auth.currentUser) {
        await firebaseLogOut();
      }
    } catch (err) {
      console.warn('Firebase sign-out warning:', err);
    }
    setUser(null);
    setProfile(null);
    setFactories([]);
    setData(EMPTY_DATA);
    setShowOnboarding(false);
    setActiveFactoryId(null);
  }, [setActiveFactoryId]);

  const switchFactory = useCallback(
    async (factoryId: string) => {
      setActiveFactoryId(factoryId);
      setLoadingWorkspace(true);
      try {
        if (user) {
          void updateUserProfile(user.uid, { activeFactoryId: factoryId });
        }
        const ws = await loadFactoryWorkspace(factoryId);
        setData(ws);
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [setActiveFactoryId, user],
  );

  return (
    <WorkspaceContext.Provider
      value={{
        authReady,
        user,
        profile,
        factories,
        activeFactory,
        data,
        loadingWorkspace,
        showOnboarding,
        setShowOnboarding,
        refreshAll,
        refreshWorkspace,
        switchFactory,
        signInLocal,
        signUpLocal,
        enterDemoAccount,
        signOutAll,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
};

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
