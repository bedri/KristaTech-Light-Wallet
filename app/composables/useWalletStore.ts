import { computed, shallowRef } from 'vue';
import type { NetworkId, SignedTransaction, TipConsensusReport } from '@kristatech/sdk';
import {
  DEFAULT_NETWORK_ENDPOINTS,
  UnlockedWalletSession,
  checkMultiServerConsensus,
  createHdWalletProfile,
  createWalletTransport,
  createWatchOnlyProfile,
  deriveWatchOnlyAddressList,
  restoreFromMnemonicProfile,
  restoreFromWifOrBip38Profile,
  sanitizeEndpointsConfig,
  syncWalletState,
  unlockWalletProfile,
  verifySelectedInputsOnline,
  verifyTransactionSpv,
  type NetworkEndpointsConfig,
  type StoredWalletProfile,
  type WalletSyncSnapshot,
  type WalletTransportBundle
} from '~/utils/walletCore';

export type WalletTab =
  | 'overview'
  | 'send'
  | 'receive'
  | 'activity'
  | 'tools'
  | 'glossary'
  | 'settings';

const AUTO_SYNC_POLL_MS = 15_000;
const AUTO_SYNC_DEBOUNCE_MS = 400;
const SUBSCRIPTION_RETRY_COOLDOWN_MS = 60_000;
const UNLOCK_BACKOFF_MS = [0, 0, 0, 2000, 5000, 15_000, 30_000, 60_000] as const;

let failedUnlockCount = 0;
let unlockBlockedUntil = 0;
let activeBundle: WalletTransportBundle | null = null;
let activeEndpointsKey: string | null = null;
let activeSubKey: string | null = null;
let unsubFns: Array<() => void> = [];
let lockTimer: ReturnType<typeof setTimeout> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let autoSyncDebounce: ReturnType<typeof setTimeout> | null = null;
let visibilityListener: (() => void) | null = null;
let inFlightSync: Promise<void> | null = null;
let resyncRequested = false;
let subscribeGeneration = 0;
let lastSubAttemptFailedAt = 0;

export interface SpvCheckRecord {
  verified: boolean;
  blockHeight: number;
  merkleroot: string;
  pos: number;
  crossChecked?: boolean;
  error?: string;
}

const PROFILES_KEY = 'krista_lite_profiles_v1';
const ACTIVE_PROFILE_KEY = 'krista_lite_active_id_v1';
const AUTOLOCK_KEY = 'krista_lite_autolock_mins_v1';

function readStoredProfiles(): StoredWalletProfile[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredWalletProfile[]) : [];
  } catch {
    return [];
  }
}

function writeStoredProfiles(profiles: StoredWalletProfile[], activeId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
    if (activeId) window.localStorage.setItem(ACTIVE_PROFILE_KEY, activeId);
    else window.localStorage.removeItem(ACTIVE_PROFILE_KEY);
  } catch {
    // ignore
  }
}

function readActiveProfileId(profiles: StoredWalletProfile[]): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.localStorage.getItem(ACTIVE_PROFILE_KEY);
    if (saved && profiles.some((p) => p.id === saved)) return saved;
  } catch {
    // ignore
  }
  return profiles[0]?.id ?? null;
}

function readAutoLockMins(): number {
  if (typeof window === 'undefined') return 15;
  try {
    const raw = Number.parseInt(window.localStorage.getItem(AUTOLOCK_KEY) ?? '15', 10);
    return Number.isFinite(raw) && raw >= 1 && raw <= 120 ? raw : 15;
  } catch {
    return 15;
  }
}

export function useWalletStore() {
  const profiles = useState<StoredWalletProfile[]>('kw-profiles', readStoredProfiles);
  const activeProfileId = useState<string | null>('kw-active-id', () =>
    readActiveProfileId(profiles.value)
  );
  const session = shallowRef<UnlockedWalletSession | null>(
    useState<UnlockedWalletSession | null>('kw-session', () => null).value
  );
  const sharedSessionState = useState<UnlockedWalletSession | null>('kw-session', () => null);

  const activeTab = useState<WalletTab>('kw-tab', () => 'overview');
  const snapshot = useState<WalletSyncSnapshot | null>('kw-snapshot', () => null);
  const syncing = useState<boolean>('kw-syncing', () => false);
  const connected = useState<boolean>('kw-connected', () => false);
  const lastError = useState<string | null>('kw-error', () => null);
  const consensusReport = useState<TipConsensusReport | null>('kw-consensus', () => null);
  const spvMap = useState<Record<string, SpvCheckRecord>>('kw-spv-map', () => ({}));
  const toast = useState<{ text: string; kind: 'ok' | 'warn' | 'err' } | null>(
    'kw-toast',
    () => null
  );
  const autoLockMinutes = useState<number>('kw-autolock', readAutoLockMins);
  const pendingReceiveIdx = useState<number>('kw-recv-idx', () => 0);
  const pendingTaprootIdx = useState<number>('kw-tap-idx', () => 0);

  const activeProfile = computed(
    () => profiles.value.find((p) => p.id === activeProfileId.value) ?? null
  );
  const isWatchOnly = computed(() => activeProfile.value?.mode === 'watch_only');
  const isUnlocked = computed(() => {
    const prof = activeProfile.value;
    if (!prof) return false;
    if (prof.mode === 'watch_only') return true;
    return sharedSessionState.value?.profileId === prof.id;
  });

  const activeAddresses = computed<{ p2pkh: string[]; taproot: string[]; all: string[] }>(() => {
    const prof = activeProfile.value;
    if (!prof) return { p2pkh: [], taproot: [], all: [] };
    if (sharedSessionState.value && sharedSessionState.value.profileId === prof.id) {
      return sharedSessionState.value.listTrackedAddresses(prof.receiveCount, prof.taprootCount);
    }
    if (prof.mode === 'watch_only') {
      const addrs = deriveWatchOnlyAddressList(prof, prof.receiveCount);
      return {
        p2pkh: prof.publicAddresses.p2pkh.length > 0 ? prof.publicAddresses.p2pkh : addrs,
        taproot: prof.publicAddresses.taproot,
        all: addrs
      };
    }
    return {
      p2pkh: prof.publicAddresses.p2pkh,
      taproot: prof.publicAddresses.taproot,
      all: [...prof.publicAddresses.p2pkh, ...prof.publicAddresses.taproot]
    };
  });

  const showToast = (text: string, kind: 'ok' | 'warn' | 'err' = 'ok') => {
    toast.value = { text, kind };
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.value = null;
    }, 5500);
  };

  const resetAutoLockTimer = () => {
    if (lockTimer) clearTimeout(lockTimer);
    const curSession = sharedSessionState.value;
    if (!curSession) return;
    lockTimer = setTimeout(() => {
      lockWallet();
    }, autoLockMinutes.value * 60_000);
  };

  const setAutoLockMinutes = (mins: number) => {
    const clean = Math.max(1, Math.min(120, Math.round(mins)));
    autoLockMinutes.value = clean;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(AUTOLOCK_KEY, String(clean));
      } catch {}
    }
    resetAutoLockTimer();
  };

  const persistProfile = (next: StoredWalletProfile) => {
    const idx = profiles.value.findIndex((p) => p.id === next.id);
    const updated = [...profiles.value];
    if (idx >= 0) updated[idx] = next;
    else updated.push(next);
    profiles.value = updated;
    activeProfileId.value = next.id;
    writeStoredProfiles(updated, next.id);
  };

  const clearSubscriptions = (): void => {
    for (const fn of unsubFns) {
      try {
        fn();
      } catch {
        // ignore unsubscribe errors on teardown
      }
    }
    unsubFns = [];
    activeSubKey = null;
  };

  const stopAutoSyncLoop = (): void => {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (autoSyncDebounce) {
      clearTimeout(autoSyncDebounce);
      autoSyncDebounce = null;
    }
    if (typeof document !== 'undefined' && visibilityListener) {
      document.removeEventListener('visibilitychange', visibilityListener);
      visibilityListener = null;
    }
  };

  const teardownTransport = async (): Promise<void> => {
    subscribeGeneration++;
    lastSubAttemptFailedAt = 0;
    clearSubscriptions();
    if (activeBundle) {
      const old = activeBundle;
      activeBundle = null;
      activeEndpointsKey = null;
      await old.close().catch(() => {});
    }
    connected.value = false;
  };

  const canAutoSyncNow = (): boolean => {
    const prof = activeProfile.value;
    if (!prof) return false;
    if (prof.mode !== 'watch_only' && !sharedSessionState.value) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return false;
    return true;
  };

  const scheduleDebouncedRefresh = (): void => {
    if (typeof window === 'undefined') return;
    if (!canAutoSyncNow()) return;
    if (autoSyncDebounce) clearTimeout(autoSyncDebounce);
    autoSyncDebounce = setTimeout(() => {
      autoSyncDebounce = null;
      if (canAutoSyncNow()) {
        void refreshState({ silent: true });
      }
    }, AUTO_SYNC_DEBOUNCE_MS);
  };

  const startAutoSyncLoop = (): void => {
    if (typeof window === 'undefined') return;
    const prof = activeProfile.value;
    if (!prof) return;
    if (prof.mode !== 'watch_only' && !sharedSessionState.value) return;

    if (!pollTimer) {
      pollTimer = setInterval(() => {
        if (canAutoSyncNow()) {
          void refreshState({ silent: true });
        }
      }, AUTO_SYNC_POLL_MS);
    }

    if (typeof document !== 'undefined' && !visibilityListener) {
      visibilityListener = () => {
        if (document.visibilityState === 'visible' && canAutoSyncNow()) {
          scheduleDebouncedRefresh();
        }
      };
      document.addEventListener('visibilitychange', visibilityListener);
    }
  };

  const ensureTransportAndSubscribe = async (
    prof: StoredWalletProfile,
    forceSubscribeRetry = true
  ): Promise<WalletTransportBundle | null> => {
    const addrs =
      activeProfile.value?.id === prof.id
        ? activeAddresses.value.all
        : [...prof.publicAddresses.p2pkh, ...prof.publicAddresses.taproot];
    const endpointsKey = `${prof.network}|${prof.endpoints.electrumUrls.join(',')}|${prof.endpoints.explorerUrl}`;
    const subKey = `${prof.id}|${endpointsKey}|${addrs.join(',')}`;

    if (activeBundle && activeEndpointsKey !== endpointsKey) {
      await teardownTransport();
    }
    if (!activeBundle) {
      activeBundle = createWalletTransport(prof.network, prof.endpoints);
      activeEndpointsKey = endpointsKey;
    }

    if (activeSubKey === subKey) {
      return activeBundle;
    }
    if (
      !forceSubscribeRetry &&
      lastSubAttemptFailedAt > 0 &&
      Date.now() - lastSubAttemptFailedAt < SUBSCRIPTION_RETRY_COOLDOWN_MS
    ) {
      return activeBundle;
    }

    clearSubscriptions();
    const gen = ++subscribeGeneration;

    for (const electrum of activeBundle.electrums) {
      const localUnsubs: Array<() => void> = [];
      try {
        let initializedHeaders = false;
        let lastHeaderKey: string | null = null;
        const unsubH = await electrum.subscribeHeaders((tip) => {
          const tipKey = `${tip.height}:${tip.hash ?? ''}`;
          if (!initializedHeaders) {
            initializedHeaders = true;
            lastHeaderKey = tipKey;
            return;
          }
          if (tipKey === lastHeaderKey) return;
          lastHeaderKey = tipKey;
          scheduleDebouncedRefresh();
        });
        if (gen !== subscribeGeneration || !activeBundle) {
          try {
            unsubH();
          } catch {}
          return null;
        }
        localUnsubs.push(unsubH);

        for (const addr of addrs) {
          let initializedAddr = false;
          let lastStatus: string | null = null;
          const unsubA = await electrum.subscribeAddress(addr, (statusHash) => {
            if (!initializedAddr) {
              initializedAddr = true;
              lastStatus = statusHash;
              return;
            }
            if (statusHash === lastStatus) return;
            lastStatus = statusHash;
            scheduleDebouncedRefresh();
          });
          if (gen !== subscribeGeneration || !activeBundle) {
            try {
              unsubA();
            } catch {}
            for (const fn of localUnsubs) {
              try {
                fn();
              } catch {}
            }
            return null;
          }
          localUnsubs.push(unsubA);
        }

        unsubFns = localUnsubs;
        activeSubKey = subKey;
        lastSubAttemptFailedAt = 0;
        return activeBundle;
      } catch {
        for (const fn of localUnsubs) {
          try {
            fn();
          } catch {}
        }
      }
    }

    activeSubKey = null;
    lastSubAttemptFailedAt = Date.now();
    return activeBundle;
  };

  const refreshState = async (options?: { silent?: boolean }): Promise<void> => {
    const silent =
      options && typeof options === 'object' && 'silent' in options ? Boolean(options.silent) : false;

    if (inFlightSync) {
      if (!silent) {
        resyncRequested = true;
      }
      return inFlightSync;
    }

    const prof = activeProfile.value;
    if (!prof) return;
    const addrs = activeAddresses.value.all;
    if (addrs.length === 0) return;

    const run = async (): Promise<void> => {
      if (!silent) {
        syncing.value = true;
      }
      lastError.value = null;
      try {
        const bundle = await ensureTransportAndSubscribe(prof, !silent);
        if (!bundle || activeProfile.value?.id !== prof.id) return;
        const snap = await syncWalletState(bundle.transport, addrs, prof.network);
        if (activeProfile.value?.id !== prof.id) return;
        snapshot.value = snap;
        connected.value = true;
        startAutoSyncLoop();
      } catch (err) {
        connected.value = false;
        clearSubscriptions();
        lastSubAttemptFailedAt = Date.now();
        if (!silent || !snapshot.value) {
          lastError.value = err instanceof Error ? err.message : String(err);
        }
        startAutoSyncLoop();
      } finally {
        if (!silent) {
          syncing.value = false;
        }
        inFlightSync = null;
        if (resyncRequested) {
          resyncRequested = false;
          void refreshState();
        }
      }
    };

    inFlightSync = run();
    return inFlightSync;
  };

  const setActiveSession = async (
    prof: StoredWalletProfile,
    unlocked: UnlockedWalletSession | null
  ) => {
    sharedSessionState.value?.wipe();
    sharedSessionState.value = unlocked;
    session.value = unlocked;
    pendingReceiveIdx.value = 0;
    pendingTaprootIdx.value = 0;
    snapshot.value = null;
    spvMap.value = {};
    persistProfile(prof);
    resetAutoLockTimer();
    await ensureTransportAndSubscribe(prof);
    await refreshState();
  };

  const createNewHdWallet = async (params: {
    label?: string;
    password: string;
    network: NetworkId;
    wordCount: 12 | 24;
    passphrase?: string;
  }): Promise<string> => {
    const { profile, session: newSession, mnemonic } = await createHdWalletProfile({
      label: params.label,
      password: params.password,
      network: params.network,
      wordCount: params.wordCount,
      passphrase: params.passphrase
    });
    await setActiveSession(profile, newSession);
    return mnemonic;
  };

  const restoreMnemonicWallet = async (params: {
    label?: string;
    mnemonic: string;
    passphrase?: string;
    password: string;
    network: NetworkId;
  }) => {
    const { profile, session: newSession } = await restoreFromMnemonicProfile(params);
    await setActiveSession(profile, newSession);
  };

  const restoreKeyWallet = async (params: {
    label?: string;
    keyInput: string;
    bip38Passphrase?: string;
    password: string;
    network: NetworkId;
  }) => {
    const { profile, session: newSession } = await restoreFromWifOrBip38Profile(params);
    await setActiveSession(profile, newSession);
  };

  const addWatchOnlyWallet = async (params: {
    label?: string;
    input: string;
    network: NetworkId;
  }) => {
    const profile = createWatchOnlyProfile(params);
    await setActiveSession(profile, null);
  };

  const unlock = async (password: string) => {
    const prof = activeProfile.value;
    if (!prof) throw new Error('No stored wallet profile');
    if (unlockBlockedUntil > Date.now()) {
      const sec = Math.max(1, Math.ceil((unlockBlockedUntil - Date.now()) / 1000));
      throw new Error(`Too many failed unlock attempts. Wait ${sec}s.`);
    }
    let unlocked: UnlockedWalletSession;
    try {
      unlocked = await unlockWalletProfile(prof, password);
      failedUnlockCount = 0;
      unlockBlockedUntil = 0;
    } catch (err) {
      failedUnlockCount++;
      const waitMs =
        UNLOCK_BACKOFF_MS[Math.min(failedUnlockCount, UNLOCK_BACKOFF_MS.length - 1)] ?? 60_000;
      unlockBlockedUntil = waitMs > 0 ? Date.now() + waitMs : 0;
      throw err;
    }

    const tracked = unlocked.listTrackedAddresses(prof.receiveCount, prof.taprootCount);
    const updatedProf: StoredWalletProfile = {
      ...prof,
      publicAddresses: {
        p2pkh: tracked.p2pkh,
        taproot: prof.mode === 'hd' ? tracked.taproot : []
      }
    };
    if (
      JSON.stringify(updatedProf.publicAddresses) !== JSON.stringify(prof.publicAddresses)
    ) {
      persistProfile(updatedProf);
    }

    sharedSessionState.value = unlocked;
    session.value = unlocked;
    resetAutoLockTimer();
    await ensureTransportAndSubscribe(updatedProf);
    await refreshState();
  };

  const lockWallet = () => {
    if (lockTimer) {
      clearTimeout(lockTimer);
      lockTimer = null;
    }
    stopAutoSyncLoop();
    sharedSessionState.value?.wipe();
    sharedSessionState.value = null;
    session.value = null;
    void teardownTransport();
  };

  const wipeActiveProfile = async () => {
    const prof = activeProfile.value;
    lockWallet();
    await teardownTransport();
    if (!prof) return;
    const remaining = profiles.value.filter((p) => p.id !== prof.id);
    profiles.value = remaining;
    activeProfileId.value = remaining[0]?.id ?? null;
    writeStoredProfiles(remaining, activeProfileId.value);
    snapshot.value = null;
    spvMap.value = {};
  };

  const addNextReceiveAddress = async () => {
    const prof = activeProfile.value;
    if (!prof || prof.mode === 'wif') return;
    const nextCount = prof.receiveCount + 1;
    let nextP2pkh = [...prof.publicAddresses.p2pkh];
    if (sharedSessionState.value) {
      nextP2pkh = sharedSessionState.value.listTrackedAddresses(nextCount, prof.taprootCount).p2pkh;
    }
    const updated: StoredWalletProfile = {
      ...prof,
      receiveCount: nextCount,
      publicAddresses: { p2pkh: nextP2pkh, taproot: prof.publicAddresses.taproot }
    };
    persistProfile(updated);
    pendingReceiveIdx.value = nextCount - 1;
    await ensureTransportAndSubscribe(updated);
    await refreshState();
  };

  const addNextTaprootAddress = async () => {
    const prof = activeProfile.value;
    if (!prof || prof.mode !== 'hd') return;
    const nextCount = prof.taprootCount + 1;
    let nextTap = [...prof.publicAddresses.taproot];
    if (sharedSessionState.value) {
      nextTap = sharedSessionState.value.listTrackedAddresses(prof.receiveCount, nextCount).taproot;
    }
    const updated: StoredWalletProfile = {
      ...prof,
      taprootCount: nextCount,
      publicAddresses: { p2pkh: prof.publicAddresses.p2pkh, taproot: nextTap }
    };
    persistProfile(updated);
    pendingTaprootIdx.value = nextCount - 1;
    await ensureTransportAndSubscribe(updated);
    await refreshState();
  };

  const updateEndpoints = async (network: NetworkId, endpoints: NetworkEndpointsConfig) => {
    const prof = activeProfile.value;
    if (!prof) return;
    const safeEndpoints = sanitizeEndpointsConfig(network, endpoints);
    const networkChanged = network !== prof.network;
    let nextAddrs = prof.publicAddresses;
    if (networkChanged && prof.mode === 'watch_only' && prof.watchOnly?.kind === 'xpub') {
      const derived = deriveWatchOnlyAddressList({ ...prof, network }, prof.receiveCount);
      nextAddrs = { p2pkh: derived, taproot: [] };
    }
    const updated: StoredWalletProfile = {
      ...prof,
      network,
      publicAddresses: nextAddrs,
      endpoints: safeEndpoints
    };
    persistProfile(updated);
    snapshot.value = null;
    if (networkChanged && prof.mode !== 'watch_only') {
      // Lock wallet on network switch so BIP39 passphrase is preserved and keys re-derive on unlock
      lockWallet();
      return;
    }
    await ensureTransportAndSubscribe(updated);
    await refreshState();
  };

  const runConsensusCheck = async () => {
    const prof = activeProfile.value;
    if (!prof) return null;
    const rep = await checkMultiServerConsensus(prof.endpoints.electrumUrls, prof.network);
    consensusReport.value = rep;
    return rep;
  };

  const verifySelectedTransactionInputs = async (
    signedTx: SignedTransaction
  ): Promise<void> => {
    const prof = activeProfile.value;
    const snap = snapshot.value;
    if (!prof || !snap) return;
    const bundle = activeBundle ?? (await ensureTransportAndSubscribe(prof));
    if (!bundle) return;
    await verifySelectedInputsOnline(bundle, signedTx.tx.inputs, snap.utxos);
  };

  const broadcastRawTx = async (rawHex: string): Promise<string> => {
    const prof = activeProfile.value;
    if (!prof) throw new Error('No active wallet');
    const bundle = activeBundle ?? (await ensureTransportAndSubscribe(prof));
    if (!bundle) throw new Error('Wallet transport unavailable');
    const txid = await bundle.transport.broadcastTransaction(rawHex);
    await refreshState({ silent: true });
    return txid;
  };

  const verifyTxSpv = async (txid: string): Promise<SpvCheckRecord> => {
    const prof = activeProfile.value;
    if (!prof) throw new Error('No active wallet');
    const bundle = activeBundle ?? (await ensureTransportAndSubscribe(prof));
    if (!bundle) throw new Error('Wallet transport unavailable');
    const res = await verifyTransactionSpv(bundle, txid);
    spvMap.value = { ...spvMap.value, [txid]: res };
    return res;
  };

  const exportEncryptedBackup = (): string | null => {
    const prof = activeProfile.value;
    if (!prof) return null;
    if (prof.mode !== 'watch_only' && !isUnlocked.value) {
      throw new Error('Unlock wallet before exporting backup');
    }
    return JSON.stringify(prof, null, 2);
  };

  return {
    profiles,
    activeProfile,
    session: sharedSessionState,
    isUnlocked,
    isWatchOnly,
    activeAddresses,
    activeTab,
    snapshot,
    syncing,
    connected,
    lastError,
    consensusReport,
    spvMap,
    toast,
    autoLockMinutes,
    pendingReceiveIdx,
    pendingTaprootIdx,
    defaultEndpoints: DEFAULT_NETWORK_ENDPOINTS,
    showToast,
    resetAutoLockTimer,
    setAutoLockMinutes,
    createNewHdWallet,
    restoreMnemonicWallet,
    restoreKeyWallet,
    addWatchOnlyWallet,
    unlock,
    lockWallet,
    wipeActiveProfile,
    addNextReceiveAddress,
    addNextTaprootAddress,
    updateEndpoints,
    runConsensusCheck,
    refreshState,
    verifySelectedTransactionInputs,
    broadcastRawTx,
    verifyTxSpv,
    exportEncryptedBackup
  };
}
