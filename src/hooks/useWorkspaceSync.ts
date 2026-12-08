import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { ToastMessage, WorkspaceState } from '../types/neuralTrack';
import { createInitialWorkspaceState } from '../data/initialState';
import { AppUser } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  hydrateWorkspaceFromDoc,
  PersistedWorkspacePayload,
  safeHttpsUrl,
  sanitizeWorkspacePayload,
} from '../lib/workspaceSync';
import {
  clearOfflineCache,
  getOfflineCache,
  getOfflineCacheWithIdbFallback,
  hasMeaningfulWorkspaceData,
  isTransientOfflineError,
  mergeOfflinePayloadWithRemote,
  readLocalWorkspaceMirror,
  readLocalWorkspaceMirrorWithIdbFallback,
  saveLocalWorkspaceMirror,
  saveOfflineCache,
  stateFromPayload,
} from '../lib/offlineCache';
import { flushPendingAttachmentUploads } from '../lib/attachmentStorage';
import { getV2EmbedForWorkspaceFallback } from '../lib/v2CloudSync';

const INITIAL_PAYLOAD_JSON = JSON.stringify(
  sanitizeWorkspacePayload(createInitialWorkspaceState())
);

export type SyncHealthStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface WorkspaceSyncHealth {
  status: SyncHealthStatus;
  lastSyncedAt: string | null;
  errorMessage: string | null;
}

interface UseWorkspaceSyncArgs {
  user: AppUser | null;
  emailVerified: boolean;
  authReady: boolean;
  state: WorkspaceState;
  setState: React.Dispatch<React.SetStateAction<WorkspaceState>>;
  stateRef: React.MutableRefObject<WorkspaceState>;
  pushToast: (message: string, tone?: ToastMessage['tone']) => void;
}

function attachFallbackV2(
  uid: string,
  payload: PersistedWorkspacePayload
): Record<string, unknown> {
  const v2Embed = getV2EmbedForWorkspaceFallback(uid);
  if (!v2Embed) {
    return payload as unknown as Record<string, unknown>;
  }
  const combined: Record<string, unknown> = {
    ...(payload as unknown as Record<string, unknown>),
    __v2: v2Embed,
  };
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(combined)).length;
    if (bytes <= 900_000) {
      return combined;
    }
  } catch {
    // Fallback to V1 payload only if measurement fails
  }
  return payload as unknown as Record<string, unknown>;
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
  const [syncHealth, setSyncHealth] = useState<WorkspaceSyncHealth>({
    status: 'idle',
    lastSyncedAt: null,
    errorMessage: null,
  });

  const userRef = useRef(user);
  userRef.current = user;

  const emailVerifiedRef = useRef(emailVerified);
  emailVerifiedRef.current = emailVerified;

  const cloudHydratedRef = useRef(false);
  const hydratedUidRef = useRef<string | null>(null);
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

  const ensureProfileRow = useCallback(async (uid: string) => {
    if (!supabase) return;
    const currentUser = userRef.current;
    if (!currentUser?.email) return;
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
  }, []);

  const upsertWorkspacePayload = useCallback(
    async (uid: string, payload: PersistedWorkspacePayload) => {
      if (!supabase) return;
      const bodyPayload = attachFallbackV2(uid, payload);
      const attempt = () =>
        supabase!.from('workspaces').upsert(
          {
            user_id: uid,
            schema_version: 2,
            payload: bodyPayload,
          },
          { onConflict: 'user_id' }
        );

      let { error } = await attempt();
      if (error) {
        await ensureProfileRow(uid).catch(() => {});
        const retry = await attempt();
        error = retry.error;
      }
      if (error) throw error;
    },
    [ensureProfileRow]
  );

  const flushOfflineQueue = useCallback(
    async (uid: string) => {
      if (!supabase) return;
      if (userRef.current?.authProvider !== 'supabase') return;
      if (flushingOfflineRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (!emailVerifiedRef.current && !userRef.current?.emailVerified) return;

      const offlineRecord = await getOfflineCacheWithIdbFallback(uid);
      if (!offlineRecord) return;

      flushingOfflineRef.current = true;
      setSyncHealth((prev) => ({ ...prev, status: 'syncing', errorMessage: null }));

      try {
        const { data: existingRow, error: fetchError } = await supabase
          .from('workspaces')
          .select('payload')
          .eq('user_id', uid)
          .maybeSingle();

        if (fetchError) throw fetchError;

        const remoteHydrated =
          existingRow && existingRow.payload && typeof existingRow.payload === 'object'
            ? hydrateWorkspaceFromDoc(existingRow.payload as Record<string, unknown>, {
                drawerOpen: stateRef.current.drawerOpen,
                tunnelVisionOpen: stateRef.current.tunnelVisionOpen,
                settingsOpen: stateRef.current.settingsOpen,
              })
            : null;

        // Guard: NEVER let an empty/default offline record overwrite populated remote data!
        const offlineHasData = hasMeaningfulWorkspaceData(offlineRecord.payload);
        if (!offlineHasData && remoteHydrated && hasMeaningfulWorkspaceData(remoteHydrated)) {
          const remoteSanitized = sanitizeWorkspacePayload(remoteHydrated);
          const remoteJson = JSON.stringify(remoteSanitized);
          lastSyncedJsonRef.current = remoteJson;
          cloudHydratedRef.current = true;
          hydratedUidRef.current = uid;
          applyingRemoteRef.current = true;
          setState(remoteHydrated);
          saveLocalWorkspaceMirror(uid, remoteHydrated);
          clearOfflineCache(false);
          setSyncHealth({
            status: 'synced',
            lastSyncedAt: new Date().toISOString(),
            errorMessage: null,
          });
          return;
        }

        let payloadToUpload = sanitizeWorkspacePayload(
          stateFromPayload(offlineRecord.payload, {
            drawerOpen: stateRef.current.drawerOpen,
            tunnelVisionOpen: stateRef.current.tunnelVisionOpen,
            settingsOpen: stateRef.current.settingsOpen,
          })
        );

        if (!existingRow) {
          await ensureProfileRow(uid);
        }

        if (remoteHydrated && offlineRecord.ownerUid === null) {
          payloadToUpload = mergeOfflinePayloadWithRemote(remoteHydrated, offlineRecord.payload);
        }

        await upsertWorkspacePayload(uid, payloadToUpload);

        const syncedJson = JSON.stringify(payloadToUpload);
        lastSyncedJsonRef.current = syncedJson;
        cloudHydratedRef.current = true;
        hydratedUidRef.current = uid;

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
        setSyncHealth({
          status: 'synced',
          lastSyncedAt: new Date().toISOString(),
          errorMessage: null,
        });
        pushToast(
          `Synced ${offlineRecord.pendingCount} offline update${
            offlineRecord.pendingCount === 1 ? '' : 's'
          } online`,
          'success'
        );
      } catch (err) {
        if (!isTransientOfflineError(err)) {
          console.error('Supabase offline flush failed:', err);
          const message =
            err instanceof Error ? err.message : 'Verify Supabase schema is applied.';
          setSyncHealth((prev) => ({ ...prev, status: 'error', errorMessage: message }));
          if (!cloudErrorNotifiedRef.current) {
            cloudErrorNotifiedRef.current = true;
            pushToast(
              'Cloud sync paused — verify supabase/schema.sql is applied. Changes stay saved locally.',
              'warning'
            );
          }
        } else {
          setSyncHealth((prev) => ({ ...prev, status: 'offline' }));
        }
      } finally {
        flushingOfflineRef.current = false;
      }
    },
    [ensureProfileRow, pushToast, setState, stateRef, upsertWorkspacePayload]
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
      setSyncHealth((prev) => ({ ...prev, status: 'offline' }));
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
  }, [authReady, userUid, userProvider, emailVerified, isOnline, flushOfflineQueue]);

  // Mirror state locally ONLY when `state` is verified for the active `userUid`
  // and NEVER overwrite a populated local mirror with an unhydrated initial blank state.
  useEffect(() => {
    if (hydratedUidRef.current !== userUid) return;
    const existingMirror = readLocalWorkspaceMirror(userUid);
    if (
      !hasMeaningfulWorkspaceData(state) &&
      existingMirror &&
      hasMeaningfulWorkspaceData(existingMirror) &&
      !cloudHydratedRef.current
    ) {
      return;
    }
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
        hydratedUidRef.current = null;
        applyingRemoteRef.current = true;
        const guestMirror = readLocalWorkspaceMirror(null);
        setState(guestMirror ?? createInitialWorkspaceState());
      } else {
        hydratedUidRef.current = null;
      }
      setSyncHealth((prev) => ({
        ...prev,
        status: isOnline ? 'idle' : 'offline',
        errorMessage: null,
      }));
      return;
    }

    const uid = userUid;
    prevUidRef.current = uid;
    let cancelled = false;
    cloudHydratedRef.current = false;

    const hydrateLocalForUser = async (): Promise<{ restored: boolean }> => {
      const syncPending = getOfflineCache(uid);
      if (syncPending && hasMeaningfulWorkspaceData(syncPending.payload)) {
        const restored = stateFromPayload(syncPending.payload, {
          drawerOpen: stateRef.current.drawerOpen,
          tunnelVisionOpen: stateRef.current.tunnelVisionOpen,
          settingsOpen: stateRef.current.settingsOpen,
        });
        applyingRemoteRef.current = true;
        hydratedUidRef.current = uid;
        setState(restored);
        return { restored: true };
      }

      const syncMirror = readLocalWorkspaceMirror(uid);
      if (syncMirror && hasMeaningfulWorkspaceData(syncMirror)) {
        applyingRemoteRef.current = true;
        hydratedUidRef.current = uid;
        setState(syncMirror);
        return { restored: true };
      }

      const idbPending = await getOfflineCacheWithIdbFallback(uid);
      if (!cancelled && idbPending && hasMeaningfulWorkspaceData(idbPending.payload)) {
        const restored = stateFromPayload(idbPending.payload, {
          drawerOpen: stateRef.current.drawerOpen,
          tunnelVisionOpen: stateRef.current.tunnelVisionOpen,
          settingsOpen: stateRef.current.settingsOpen,
        });
        applyingRemoteRef.current = true;
        hydratedUidRef.current = uid;
        setState(restored);
        return { restored: true };
      }

      const idbMirror = await readLocalWorkspaceMirrorWithIdbFallback(uid);
      if (!cancelled && idbMirror && hasMeaningfulWorkspaceData(idbMirror)) {
        applyingRemoteRef.current = true;
        hydratedUidRef.current = uid;
        setState(idbMirror);
        return { restored: true };
      }

      return { restored: false };
    };

    if (!emailVerified || !supabase || userProvider !== 'supabase') {
      void hydrateLocalForUser().then(({ restored }) => {
        if (!cancelled) {
          hydratedUidRef.current = uid;
          if (!restored && prevUidRef.current === uid && !hasMeaningfulWorkspaceData(stateRef.current)) {
            applyingRemoteRef.current = true;
            setState(createInitialWorkspaceState());
          }
        }
      });
      return () => {
        cancelled = true;
      };
    }

    const client = supabase;

    const applyRemotePayload = (rawPayload: unknown) => {
      if (cancelled || !rawPayload || typeof rawPayload !== 'object') return;
      const prev = stateRef.current;
      const hydrated = hydrateWorkspaceFromDoc(rawPayload as Record<string, unknown>, {
        drawerOpen: prev.drawerOpen,
        tunnelVisionOpen: prev.tunnelVisionOpen,
        settingsOpen: prev.settingsOpen,
      });
      const remotePayloadJson = JSON.stringify(sanitizeWorkspacePayload(hydrated));
      if (remotePayloadJson !== lastSyncedJsonRef.current || hydratedUidRef.current !== uid) {
        lastSyncedJsonRef.current = remotePayloadJson;
        applyingRemoteRef.current = true;
        hydratedUidRef.current = uid;
        setState(hydrated);
      }
      cloudHydratedRef.current = true;
      cloudErrorNotifiedRef.current = false;
      saveLocalWorkspaceMirror(uid, hydrated);
      setSyncHealth({
        status: 'synced',
        lastSyncedAt: new Date().toISOString(),
        errorMessage: null,
      });
    };

    const loadInitial = async () => {
      setSyncHealth((prev) => ({
        ...prev,
        status: navigator.onLine ? 'syncing' : 'offline',
        errorMessage: null,
      }));
      await hydrateLocalForUser();
      if (cancelled) return;

      try {
        const pendingRecord = await getOfflineCacheWithIdbFallback(uid);
        if (pendingRecord && hasMeaningfulWorkspaceData(pendingRecord.payload)) {
          await flushOfflineQueue(uid);
          return;
        } else if (pendingRecord && !hasMeaningfulWorkspaceData(pendingRecord.payload)) {
          // Discard bogus empty offline cache record so it can never clobber cloud data
          clearOfflineCache(false);
        }

        const { data: existingRow, error: fetchError } = await client
          .from('workspaces')
          .select('payload')
          .eq('user_id', uid)
          .maybeSingle();

        if (cancelled) return;
        if (fetchError) throw fetchError;

        // Check if user had unsaved guest data on this origin before signing in
        const guestMirror = await readLocalWorkspaceMirrorWithIdbFallback(null);
        const guestHasData = Boolean(guestMirror && hasMeaningfulWorkspaceData(guestMirror));

        if (!existingRow) {
          const seedState =
            hasMeaningfulWorkspaceData(stateRef.current)
              ? stateRef.current
              : guestHasData && guestMirror
              ? guestMirror
              : stateRef.current;
          const payload = sanitizeWorkspacePayload(seedState);
          await ensureProfileRow(uid).catch(() => {});
          await upsertWorkspacePayload(uid, payload);

          if (!cancelled) {
            hydratedUidRef.current = uid;
            lastSyncedJsonRef.current = JSON.stringify(payload);
            cloudHydratedRef.current = true;
            if (guestHasData && guestMirror && !hasMeaningfulWorkspaceData(stateRef.current)) {
              applyingRemoteRef.current = true;
              setState(guestMirror);
            }
            saveLocalWorkspaceMirror(uid, seedState);
            clearOfflineCache(guestHasData);
            setSyncHealth({
              status: 'synced',
              lastSyncedAt: new Date().toISOString(),
              errorMessage: null,
            });
          }
        } else {
          const remoteHydrated = hydrateWorkspaceFromDoc(
            existingRow.payload as Record<string, unknown>,
            {
              drawerOpen: stateRef.current.drawerOpen,
              tunnelVisionOpen: stateRef.current.tunnelVisionOpen,
              settingsOpen: stateRef.current.settingsOpen,
            }
          );

          // If remote workspace is blank and guest has real data, promote guest data cleanly!
          if (!hasMeaningfulWorkspaceData(remoteHydrated) && guestHasData && guestMirror) {
            const payload = sanitizeWorkspacePayload(guestMirror);
            await upsertWorkspacePayload(uid, payload);
            if (!cancelled) {
              hydratedUidRef.current = uid;
              lastSyncedJsonRef.current = JSON.stringify(payload);
              cloudHydratedRef.current = true;
              applyingRemoteRef.current = true;
              setState(guestMirror);
              saveLocalWorkspaceMirror(uid, guestMirror);
              clearOfflineCache(true);
              setSyncHealth({
                status: 'synced',
                lastSyncedAt: new Date().toISOString(),
                errorMessage: null,
              });
            }
          } else {
            applyRemotePayload(existingRow.payload);
          }
        }
        void flushPendingAttachmentUploads(uid);
      } catch (err) {
        // CRITICAL SAFETY GUARD: NEVER write empty initial state into the offline queue!
        // Only preserve local edits in offline cache if stateRef.current actually holds user data.
        hydratedUidRef.current = uid;
        if (hasMeaningfulWorkspaceData(stateRef.current)) {
          saveOfflineCache(uid, stateRef.current);
        }
        if (!isTransientOfflineError(err) && !cancelled) {
          console.error('Supabase initial workspace load failed:', err);
          const msg = err instanceof Error ? err.message : 'Cloud sync unavailable.';
          setSyncHealth((prev) => ({ ...prev, status: 'error', errorMessage: msg }));
          if (!cloudErrorNotifiedRef.current) {
            cloudErrorNotifiedRef.current = true;
            pushToast(
              'Cloud sync unavailable — verify supabase/schema.sql is applied. Using local workspace.',
              'warning'
            );
          }
        } else if (!cancelled) {
          setSyncHealth((prev) => ({ ...prev, status: 'offline' }));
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
    isOnline,
    ensureProfileRow,
    flushOfflineQueue,
    pushToast,
    setState,
    stateRef,
    upsertWorkspacePayload,
  ]);

  // Debounced cloud sync when online; offline cache buffering otherwise
  useEffect(() => {
    if (!authReady) return;
    if (hydratedUidRef.current !== userUid) return;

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

    if (hasMeaningfulWorkspaceData(payload) || cloudHydratedRef.current) {
      saveOfflineCache(userUid, state);
    }

    if (!isOnline || !cloudHydratedRef.current) {
      if (!isOnline) {
        setSyncHealth((prev) => ({ ...prev, status: 'offline' }));
        if (!offlineNotifiedRef.current) {
          offlineNotifiedRef.current = true;
          pushToast(
            'Offline — changes stored in offline cache until back online.',
            'warning'
          );
        }
      }
      return;
    }

    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }

    const uid = userUid;
    setSyncHealth((prev) => ({ ...prev, status: 'syncing', errorMessage: null }));

    syncTimerRef.current = window.setTimeout(async () => {
      syncTimerRef.current = null;
      try {
        await upsertWorkspacePayload(uid, payload);

        lastSyncedJsonRef.current = serialized;
        clearOfflineCache(false);
        offlineNotifiedRef.current = false;
        cloudErrorNotifiedRef.current = false;
        setSyncHealth({
          status: 'synced',
          lastSyncedAt: new Date().toISOString(),
          errorMessage: null,
        });
      } catch (err) {
        if (hasMeaningfulWorkspaceData(stateRef.current)) {
          saveOfflineCache(uid, stateRef.current);
        }
        if (isTransientOfflineError(err)) {
          setSyncHealth((prev) => ({ ...prev, status: 'offline' }));
          if (!offlineNotifiedRef.current) {
            offlineNotifiedRef.current = true;
            pushToast(
              'Connection interrupted — edits stored in offline cache for auto-sync.',
              'warning'
            );
          }
        } else {
          console.error('Supabase workspace sync failed:', err);
          const msg = err instanceof Error ? err.message : 'Supabase sync failed.';
          setSyncHealth((prev) => ({ ...prev, status: 'error', errorMessage: msg }));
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
  }, [
    state,
    authReady,
    userUid,
    userProvider,
    emailVerified,
    isOnline,
    pushToast,
    stateRef,
    upsertWorkspacePayload,
  ]);

  const forceSyncNow = useCallback(async (): Promise<boolean> => {
    if (!supabase || !userUid || !emailVerified || userProvider !== 'supabase') {
      return false;
    }
    setSyncHealth((prev) => ({ ...prev, status: 'syncing', errorMessage: null }));
    try {
      const payload = sanitizeWorkspacePayload(stateRef.current);
      await upsertWorkspacePayload(userUid, payload);
      lastSyncedJsonRef.current = JSON.stringify(payload);
      cloudHydratedRef.current = true;
      hydratedUidRef.current = userUid;
      clearOfflineCache(false);
      setSyncHealth({
        status: 'synced',
        lastSyncedAt: new Date().toISOString(),
        errorMessage: null,
      });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Manual sync failed.';
      setSyncHealth((prev) => ({ ...prev, status: 'error', errorMessage: msg }));
      return false;
    }
  }, [emailVerified, stateRef, upsertWorkspacePayload, userProvider, userUid]);

  return { isOnline, syncHealth, forceSyncNow };
}
