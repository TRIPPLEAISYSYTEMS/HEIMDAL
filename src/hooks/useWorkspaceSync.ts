import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { ToastMessage, WorkspaceState } from '../types/neuralTrack';
import { createInitialWorkspaceState } from '../data/initialState';
import { AppUser } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  hydrateWorkspaceFromDoc,
  safeHttpsUrl,
  sanitizeWorkspacePayload,
} from '../lib/workspaceSync';
import {
  clearOfflineCache,
  getOfflineCache,
  isTransientOfflineError,
  mergeOfflinePayloadWithRemote,
  readLocalWorkspaceMirror,
  saveLocalWorkspaceMirror,
  saveOfflineCache,
  stateFromPayload,
} from '../lib/offlineCache';
import { flushPendingAttachmentUploads } from '../lib/attachmentStorage';

const INITIAL_PAYLOAD_JSON = JSON.stringify(
  sanitizeWorkspacePayload(createInitialWorkspaceState())
);

interface UseWorkspaceSyncArgs {
  user: AppUser | null;
  emailVerified: boolean;
  authReady: boolean;
  state: WorkspaceState;
  setState: React.Dispatch<React.SetStateAction<WorkspaceState>>;
  stateRef: React.MutableRefObject<WorkspaceState>;
  pushToast: (message: string, tone?: ToastMessage['tone']) => void;
}

export function useWorkspaceSync({
  user,
  emailVerified,
  authReady,
  state,
  setState,
  stateRef,
  pushToast,
}: UseWorkspaceSyncArgs) {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  const userRef = useRef(user);
  userRef.current = user;

  const emailVerifiedRef = useRef(emailVerified);
  emailVerifiedRef.current = emailVerified;

  const cloudHydratedRef = useRef(false);
  const applyingRemoteRef = useRef(false);
  const lastSyncedJsonRef = useRef<string>('');
  const syncTimerRef = useRef<number | null>(null);
  const offlineNotifiedRef = useRef(false);
  const cloudErrorNotifiedRef = useRef(false);
  const flushingOfflineRef = useRef(false);
  const prevUidRef = useRef<string | null>(null);
  const syncUidRef = useRef<string | null | undefined>(undefined);

  const userUid = user?.uid ?? null;
  const userProvider = user?.authProvider ?? null;
  const userEmail = user?.email ?? null;
  const userDisplayName = user?.displayName ?? null;
  const userPhotoURL = user?.photoURL ?? null;

  const flushOfflineQueue = useCallback(
    async (uid: string) => {
      if (!supabase) return;
      if (userRef.current?.authProvider !== 'supabase') return;
      if (flushingOfflineRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (!emailVerifiedRef.current && !userRef.current?.emailVerified) return;

      const offlineRecord = getOfflineCache(uid);
      if (!offlineRecord) return;

      flushingOfflineRef.current = true;

      try {
        const { data: existingRow, error: fetchError } = await supabase
          .from('workspaces')
          .select('payload')
          .eq('user_id', uid)
          .maybeSingle();

        if (fetchError) throw fetchError;

        let payloadToUpload = sanitizeWorkspacePayload(
          stateFromPayload(offlineRecord.payload, {
            drawerOpen: stateRef.current.drawerOpen,
            tunnelVisionOpen: stateRef.current.tunnelVisionOpen,
            settingsOpen: stateRef.current.settingsOpen,
          })
        );

        const currentUser = userRef.current;
        if (!existingRow && currentUser?.email) {
          const { error: profileError } = await supabase.from('profiles').upsert(
            {
              id: uid,
              email: currentUser.email.slice(0, 254),
              display_name: (
                currentUser.displayName ??
                currentUser.email.split('@')[0] ??
                'Operator'
              ).slice(0, 120),
              avatar_url: safeHttpsUrl(currentUser.photoURL, 512),
            },
            { onConflict: 'id' }
          );
          if (profileError) throw profileError;
        }

        if (existingRow && existingRow.payload && typeof existingRow.payload === 'object') {
          const remoteHydrated = hydrateWorkspaceFromDoc(
            existingRow.payload as Record<string, unknown>,
            {
              drawerOpen: stateRef.current.drawerOpen,
              tunnelVisionOpen: stateRef.current.tunnelVisionOpen,
              settingsOpen: stateRef.current.settingsOpen,
            }
          );
          if (offlineRecord.ownerUid === null) {
            payloadToUpload = mergeOfflinePayloadWithRemote(
              remoteHydrated,
              offlineRecord.payload
            );
          }
        }

        const { error: upsertError } = await supabase.from('workspaces').upsert(
          {
            user_id: uid,
            schema_version: 2,
            payload: payloadToUpload,
          },
          { onConflict: 'user_id' }
        );
        if (upsertError) throw upsertError;

        const syncedJson = JSON.stringify(payloadToUpload);
        lastSyncedJsonRef.current = syncedJson;
        cloudHydratedRef.current = true;

        const nextState = stateFromPayload(payloadToUpload, {
          drawerOpen: stateRef.current.drawerOpen,
          tunnelVisionOpen: stateRef.current.tunnelVisionOpen,
          settingsOpen: stateRef.current.settingsOpen,
        });
        if (JSON.stringify(sanitizeWorkspacePayload(stateRef.current)) !== syncedJson) {
          applyingRemoteRef.current = true;
          setState(nextState);
        }
        saveLocalWorkspaceMirror(uid, nextState);
        clearOfflineCache(offlineRecord.ownerUid === null);
        void flushPendingAttachmentUploads(uid);
        offlineNotifiedRef.current = false;
        cloudErrorNotifiedRef.current = false;
        pushToast(
          `Synced ${offlineRecord.pendingCount} offline update${
            offlineRecord.pendingCount === 1 ? '' : 's'
          } online — offline cache cleared`,
          'success'
        );
      } catch (err) {
        if (!isTransientOfflineError(err)) {
          console.error('Supabase offline flush failed:', err);
          if (!cloudErrorNotifiedRef.current) {
            cloudErrorNotifiedRef.current = true;
            pushToast(
              'Cloud sync paused — verify supabase/schema.sql is applied. Changes stay saved locally.',
              'warning'
            );
          }
        }
      } finally {
        flushingOfflineRef.current = false;
      }
    },
    [pushToast, setState, stateRef]
  );

  // Track browser online/offline transitions
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      offlineNotifiedRef.current = false;
      const currentUser = userRef.current;
      if (
        currentUser?.uid &&
        (emailVerifiedRef.current || currentUser.emailVerified)
      ) {
        if (getOfflineCache(currentUser.uid)) {
          void flushOfflineQueue(currentUser.uid);
        } else {
          void flushPendingAttachmentUploads(currentUser.uid);
        }
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      if (!offlineNotifiedRef.current) {
        offlineNotifiedRef.current = true;
        pushToast(
          'Offline mode active — edits are cached locally and will auto-sync when online.',
          'warning'
        );
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushOfflineQueue, pushToast]);

  // Retry flushing offline cache periodically while online
  useEffect(() => {
    if (!authReady || !userUid || userProvider !== 'supabase' || !emailVerified || !isOnline) return;
    if (!getOfflineCache(userUid)) return;

    void flushOfflineQueue(userUid);
    const interval = window.setInterval(() => {
      if (getOfflineCache(userUid) && navigator.onLine) {
        void flushOfflineQueue(userUid);
      }
    }, 10000);
    return () => window.clearInterval(interval);
  }, [authReady, userUid, emailVerified, isOnline, flushOfflineQueue]);

  // Mirror state locally for fast offline startup
  useEffect(() => {
    saveLocalWorkspaceMirror(userUid, state);
  }, [state, userUid]);

  // Real-time Supabase sync & initial hydration
  useEffect(() => {
    if (!authReady) return;
    if (!userUid) {
      cloudHydratedRef.current = false;
      lastSyncedJsonRef.current = '';
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (prevUidRef.current !== null) {
        prevUidRef.current = null;
        applyingRemoteRef.current = true;
        setState(createInitialWorkspaceState());
      }
      return;
    }

    const uid = userUid;
    prevUidRef.current = uid;

    if (!emailVerified || !supabase || userProvider !== 'supabase') {
      cloudHydratedRef.current = false;
      const pendingOffline = getOfflineCache(uid);
      if (pendingOffline) {
        applyingRemoteRef.current = true;
        setState(
          stateFromPayload(pendingOffline.payload, {
            drawerOpen: stateRef.current.drawerOpen,
            tunnelVisionOpen: stateRef.current.tunnelVisionOpen,
            settingsOpen: stateRef.current.settingsOpen,
          })
        );
      } else {
        const mirrored = readLocalWorkspaceMirror(uid);
        if (mirrored) {
          applyingRemoteRef.current = true;
          setState(mirrored);
        }
      }
      return;
    }

    const client = supabase;
    let cancelled = false;
    cloudHydratedRef.current = false;

    const pendingOffline = getOfflineCache(uid);
    if (pendingOffline) {
      const restored = stateFromPayload(pendingOffline.payload, {
        drawerOpen: stateRef.current.drawerOpen,
        tunnelVisionOpen: stateRef.current.tunnelVisionOpen,
        settingsOpen: stateRef.current.settingsOpen,
      });
      applyingRemoteRef.current = true;
      setState(restored);
    } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const mirrored = readLocalWorkspaceMirror(uid);
      if (mirrored) {
        applyingRemoteRef.current = true;
        setState(mirrored);
      }
    }

    const applyRemotePayload = (rawPayload: unknown) => {
      if (cancelled || !rawPayload || typeof rawPayload !== 'object') return;
      const prev = stateRef.current;
      const hydrated = hydrateWorkspaceFromDoc(rawPayload as Record<string, unknown>, {
        drawerOpen: prev.drawerOpen,
        tunnelVisionOpen: prev.tunnelVisionOpen,
        settingsOpen: prev.settingsOpen,
      });
      const remotePayloadJson = JSON.stringify(sanitizeWorkspacePayload(hydrated));
      if (remotePayloadJson !== lastSyncedJsonRef.current) {
        lastSyncedJsonRef.current = remotePayloadJson;
        applyingRemoteRef.current = true;
        setState(hydrated);
      }
      cloudHydratedRef.current = true;
      cloudErrorNotifiedRef.current = false;
    };

    const loadInitial = async () => {
      try {
        if (getOfflineCache(uid)) {
          await flushOfflineQueue(uid);
          return;
        }

        const { data: existingRow, error: fetchError } = await client
          .from('workspaces')
          .select('payload')
          .eq('user_id', uid)
          .maybeSingle();

        if (cancelled) return;
        if (fetchError) throw fetchError;

        if (!existingRow) {
          const payload = sanitizeWorkspacePayload(stateRef.current);
          if (userEmail) {
            const { error: profileError } = await client.from('profiles').upsert(
              {
                id: uid,
                email: userEmail.slice(0, 254),
                display_name: (
                  userDisplayName ??
                  userEmail.split('@')[0] ??
                  'Operator'
                ).slice(0, 120),
                avatar_url: safeHttpsUrl(userPhotoURL, 512),
              },
              { onConflict: 'id' }
            );
            if (profileError) throw profileError;
          }

          const { error: insertError } = await client.from('workspaces').upsert(
            {
              user_id: uid,
              schema_version: 2,
              payload,
            },
            { onConflict: 'user_id' }
          );
          if (insertError) throw insertError;

          if (!cancelled) {
            lastSyncedJsonRef.current = JSON.stringify(payload);
            cloudHydratedRef.current = true;
            clearOfflineCache(false);
          }
        } else {
          applyRemotePayload(existingRow.payload);
        }
        void flushPendingAttachmentUploads(uid);
      } catch (err) {
        saveOfflineCache(uid, stateRef.current);
        if (!isTransientOfflineError(err) && !cancelled) {
          console.error('Supabase initial workspace load failed:', err);
          if (!cloudErrorNotifiedRef.current) {
            cloudErrorNotifiedRef.current = true;
            pushToast(
              'Cloud sync unavailable — verify supabase/schema.sql is applied. Using local workspace.',
              'warning'
            );
          }
        }
      }
    };

    void loadInitial();

    const channel = client
      .channel(`heimdal-workspace:${uid}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'workspaces',
          filter: `user_id=eq.${uid}`,
        },
        (change) => {
          if (cancelled || getOfflineCache(uid)) return;
          const nextRow = change.new as { payload?: unknown } | null;
          if (nextRow?.payload) {
            applyRemotePayload(nextRow.payload);
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void client.removeChannel(channel);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [
    authReady,
    userUid,
    userProvider,
    userEmail,
    userDisplayName,
    userPhotoURL,
    emailVerified,
    flushOfflineQueue,
    pushToast,
    setState,
    stateRef,
  ]);

  // Debounced cloud sync when online; offline cache buffering otherwise
  useEffect(() => {
    if (!authReady) return;

    if (applyingRemoteRef.current) {
      applyingRemoteRef.current = false;
      return;
    }

    if (syncUidRef.current !== userUid) {
      syncUidRef.current = userUid;
      return;
    }

    const payload = sanitizeWorkspacePayload(state);
    const serialized = JSON.stringify(payload);

    if (!userUid || !emailVerified || !supabase || userProvider !== 'supabase') {
      if (serialized !== INITIAL_PAYLOAD_JSON && (!userUid || userProvider === 'supabase')) {
        saveOfflineCache(userUid, state);
      }
      return;
    }

    if (serialized === lastSyncedJsonRef.current && !getOfflineCache(userUid)) {
      return;
    }

    saveOfflineCache(userUid, state);

    if (!isOnline || !cloudHydratedRef.current) {
      if (!isOnline && !offlineNotifiedRef.current) {
        offlineNotifiedRef.current = true;
        pushToast(
          'Offline — changes stored in offline cache until back online.',
          'warning'
        );
      }
      return;
    }

    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }

    const client = supabase;
    const uid = userUid;

    syncTimerRef.current = window.setTimeout(async () => {
      syncTimerRef.current = null;
      try {
        const { error: upsertError } = await client.from('workspaces').upsert(
          {
            user_id: uid,
            schema_version: 2,
            payload,
          },
          { onConflict: 'user_id' }
        );
        if (upsertError) throw upsertError;

        lastSyncedJsonRef.current = serialized;
        clearOfflineCache(false);
        offlineNotifiedRef.current = false;
        cloudErrorNotifiedRef.current = false;
      } catch (err) {
        saveOfflineCache(uid, stateRef.current);
        if (isTransientOfflineError(err)) {
          if (!offlineNotifiedRef.current) {
            offlineNotifiedRef.current = true;
            pushToast(
              'Connection interrupted — edits stored in offline cache for auto-sync.',
              'warning'
            );
          }
        } else {
          console.error('Supabase workspace sync failed:', err);
          if (!cloudErrorNotifiedRef.current) {
            cloudErrorNotifiedRef.current = true;
            pushToast(
              'Could not sync changes to Supabase right now — kept safely in offline cache.',
              'warning'
            );
          }
        }
      }
    }, 650);

    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [state, authReady, userUid, userProvider, emailVerified, isOnline, pushToast, stateRef]);

  return { isOnline };
}
