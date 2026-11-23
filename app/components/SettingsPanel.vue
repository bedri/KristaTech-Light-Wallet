<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue';
import type { NetworkId } from '@kristatech/sdk';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Globe,
  KeyRound,
  Monitor,
  Moon,
  RefreshCw,
  Server,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  Wifi
} from 'lucide-vue-next';
import { useTheme } from '~/composables/useTheme';
import { useWalletI18n } from '~/composables/useWalletI18n';
import { useWalletStore } from '~/composables/useWalletStore';
import { attachDialogLightDismiss } from '~/utils/formAriaSync';
import { revealWalletMnemonic } from '~/utils/walletCore';

const { locale, languages, setLocale, t } = useWalletI18n();
const { preference: themePref, systemDark, setPreference } = useTheme();
const store = useWalletStore();

const networkInput = ref<NetworkId>(store.activeProfile.value?.network ?? 'mainnet');
const electrumText = ref('');
const explorerApiText = ref('');
const explorerWebText = ref('');
const autoLockMins = ref(store.autoLockMinutes.value);

watchEffect(() => {
  const p = store.activeProfile.value;
  if (!p) return;
  networkInput.value = p.network;
  electrumText.value = p.endpoints.electrumUrls.join('\n');
  explorerApiText.value = p.endpoints.explorerUrl ?? '';
  explorerWebText.value = p.endpoints.explorerBrowserUrl;
});

const applyNetworkPreset = (net: NetworkId) => {
  networkInput.value = net;
  const preset = store.defaultEndpoints[net];
  electrumText.value = preset.electrumUrls.join('\n');
  explorerApiText.value = preset.explorerUrl ?? '';
  explorerWebText.value = preset.explorerBrowserUrl;
};

const saving = ref(false);
const testingConsensus = ref(false);
const handleSaveEndpoints = async () => {
  saving.value = true;
  try {
    const electrumUrls = electrumText.value
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    await store.updateEndpoints(networkInput.value, {
      electrumUrls,
      explorerUrl: explorerApiText.value.trim() || undefined,
      explorerBrowserUrl: explorerWebText.value.trim()
    });
    store.showToast(t('syncedLabel'), 'ok');
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : String(err), 'err');
  } finally {
    saving.value = false;
  }
};

const handleTestConsensus = async () => {
  testingConsensus.value = true;
  try {
    await store.runConsensusCheck();
  } finally {
    testingConsensus.value = false;
  }
};

const handleExportBackup = () => {
  try {
    const json = store.exportEncryptedBackup();
    if (!json) return;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `krista-lite-vault-${store.activeProfile.value?.network ?? 'mainnet'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    store.showToast(err instanceof Error ? err.message : String(err), 'err');
  }
};

// Seed Reveal Modal (Password-gated)
const seedDialogRef = ref<HTMLDialogElement | null>(null);
const seedConfirmPw = ref('');
const revealedSeed = ref('');
const seedErr = ref('');
let seedAutoHideTimer: ReturnType<typeof setTimeout> | null = null;

const clearSeedRevealTimer = () => {
  if (seedAutoHideTimer) {
    clearTimeout(seedAutoHideTimer);
    seedAutoHideTimer = null;
  }
};

const openSeedDialog = () => {
  clearSeedRevealTimer();
  seedConfirmPw.value = '';
  revealedSeed.value = '';
  seedErr.value = '';
  seedDialogRef.value?.showModal();
};

const verifyAndRevealSeed = async () => {
  seedErr.value = '';
  clearSeedRevealTimer();
  const prof = store.activeProfile.value;
  if (!prof) return;
  try {
    revealedSeed.value = await revealWalletMnemonic(prof, seedConfirmPw.value);
    seedConfirmPw.value = '';
    seedAutoHideTimer = setTimeout(() => {
      seedDialogRef.value?.close('timeout');
    }, 60_000);
  } catch {
    seedErr.value = t('wrongPasswordErr');
  }
};

const onSeedDialogClose = () => {
  clearSeedRevealTimer();
  revealedSeed.value = '';
  seedConfirmPw.value = '';
  if (seedDialogRef.value) seedDialogRef.value.returnValue = '';
};

const onVisibilityChange = () => {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    if (seedDialogRef.value?.open) {
      seedDialogRef.value.close('hidden');
    } else {
      clearSeedRevealTimer();
      revealedSeed.value = '';
      seedConfirmPw.value = '';
    }
  }
};

// Wipe Vault Modal (Destructive -> Cancel autofocused)
const wipeDialogRef = ref<HTMLDialogElement | null>(null);
const onWipeClose = async () => {
  const rv = wipeDialogRef.value?.returnValue ?? '';
  if (wipeDialogRef.value) wipeDialogRef.value.returnValue = '';
  if (rv === 'wipe') {
    await store.wipeActiveProfile();
  }
};

const systemLabelSuffix = computed(() =>
  systemDark.value ? ` (${t('themeDark')})` : ` (${t('themeLight')})`
);

let detachSeed: (() => void) | null = null;
let detachWipe: (() => void) | null = null;

onMounted(() => {
  if (seedDialogRef.value) detachSeed = attachDialogLightDismiss(seedDialogRef.value);
  if (wipeDialogRef.value) detachWipe = attachDialogLightDismiss(wipeDialogRef.value);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
});

onBeforeUnmount(() => {
  clearSeedRevealTimer();
  revealedSeed.value = '';
  seedConfirmPw.value = '';
  detachSeed?.();
  detachWipe?.();
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange);
  }
});
</script>

<template>
  <div class="space-y-5">
    <!-- 1. Appearance & Language -->
    <section class="card-surface p-5 sm:p-6">
      <div class="flex items-center gap-3 border-b border-[var(--border-card)] pb-4">
        <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--brand-cobalt)]/30 bg-[var(--surface-elevated)] text-[var(--accent)]">
          <Settings class="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 class="text-lg font-extrabold tracking-tight">{{ t('navSettings') }}</h2>
      </div>

      <div class="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <span class="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {{ t('appearanceLabel') }}
          </span>
          <div class="mt-2 grid grid-cols-3 gap-2">
            <button
              type="button"
              class="flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors"
              :class="themePref === 'system' ? 'border-[var(--accent)] bg-[var(--surface-elevated)] text-[var(--accent)]' : 'border-[var(--border-card)] text-[var(--text-secondary)]'"
              @click="setPreference('system')"
            >
              <Monitor class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span class="truncate">{{ t('themeSystem') }}{{ systemLabelSuffix }}</span>
            </button>

            <button
              type="button"
              class="flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors"
              :class="themePref === 'light' ? 'border-[var(--accent)] bg-[var(--surface-elevated)] text-[var(--accent)]' : 'border-[var(--border-card)] text-[var(--text-secondary)]'"
              @click="setPreference('light')"
            >
              <Sun class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{{ t('themeLight') }}</span>
            </button>

            <button
              type="button"
              class="flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors"
              :class="themePref === 'dark' ? 'border-[var(--accent)] bg-[var(--surface-elevated)] text-[var(--accent)]' : 'border-[var(--border-card)] text-[var(--text-secondary)]'"
              @click="setPreference('dark')"
            >
              <Moon class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{{ t('themeDark') }}</span>
            </button>
          </div>
        </div>

        <div>
          <label
            for="settings-lang"
            class="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
          >
            {{ t('languageLabel') }}
          </label>
          <div class="relative mt-2 flex items-center">
            <Globe class="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
            <select
              id="settings-lang"
              :value="locale"
              class="wallet-input !pl-9"
              @change="setLocale(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="l in languages" :key="l.code" :value="l.code">
                {{ l.nativeName }} ({{ l.name }})
              </option>
            </select>
          </div>
        </div>
      </div>
    </section>

    <!-- 2. Network & SPV Servers -->
    <section class="card-surface space-y-4 p-5 sm:p-6">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-card)] pb-4">
        <div class="flex items-center gap-2.5">
          <Server class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span class="text-sm font-extrabold">{{ t('networkLabel') }}</span>
        </div>

        <div class="flex gap-1.5">
          <button
            v-for="n in (['mainnet', 'testnet', 'regtest'] as const)"
            :key="n"
            type="button"
            class="rounded-lg border px-3 py-1 font-mono text-xs font-semibold uppercase transition-colors"
            :class="networkInput === n ? 'border-[var(--accent)] bg-[var(--surface-elevated)] text-[var(--accent)]' : 'border-[var(--border-card)] text-[var(--text-muted)]'"
            @click="applyNetworkPreset(n)"
          >
            {{ n }}
          </button>
        </div>
      </div>

      <div>
        <label for="settings-electrum" class="block text-xs font-semibold text-[var(--text-muted)]">
          {{ t('electrumUrlsLabel') }}
        </label>
        <textarea
          id="settings-electrum"
          v-model="electrumText"
          rows="2"
          class="wallet-input mt-1.5 font-mono text-xs"
        />
      </div>

      <div>
        <label for="settings-explorer" class="block text-xs font-semibold text-[var(--text-muted)]">
          {{ t('explorerApiLabel') }}
        </label>
        <input
          id="settings-explorer"
          v-model="explorerApiText"
          type="url"
          class="wallet-input mt-1.5 font-mono text-xs"
        />
      </div>

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          :disabled="saving"
          class="btn-cobalt px-4 py-2 text-xs disabled:opacity-50"
          @click="handleSaveEndpoints"
        >
          <RefreshCw class="h-3.5 w-3.5" :class="saving ? 'motion-safe:animate-spin' : ''" aria-hidden="true" />
          <span>{{ t('saveEndpointsBtn') }}</span>
        </button>

        <button
          type="button"
          :disabled="testingConsensus"
          class="btn-ghost px-4 py-2 text-xs disabled:opacity-50"
          @click="handleTestConsensus"
        >
          <Wifi class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{{ t('testServersBtn') }}</span>
        </button>
      </div>

      <p
        v-if="store.consensusReport.value"
        class="flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold"
        :class="
          store.consensusReport.value.agreed
            ? 'border-emerald-500/30 bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
            : 'border-amber-500/30 bg-[var(--status-warn-bg)] text-[var(--status-warn)]'
        "
      >
        <CheckCircle2 v-if="store.consensusReport.value.agreed" class="h-4 w-4 shrink-0" aria-hidden="true" />
        <AlertTriangle v-else class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {{
            store.consensusReport.value.agreed
              ? t('consensusOk', {
                  count: store.consensusReport.value.matchingServers.length,
                  height: store.consensusReport.value.majorityHeight ?? 0
                })
              : t('consensusWarn', {
                  height: store.consensusReport.value.majorityHeight ?? 0
                })
          }}
        </span>
      </p>
    </section>

    <!-- 3. Vault Backup & Danger Zone -->
    <section class="card-surface space-y-4 p-5 sm:p-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <Clock class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <label for="autolock-input" class="block text-xs font-semibold text-[var(--text-secondary)]">
            {{ t('autoLockLabel') }}
          </label>
        </div>

        <div class="flex items-center gap-2">
          <input
            id="autolock-input"
            v-model.number="autoLockMins"
            type="number"
            min="1"
            max="120"
            class="wallet-input !w-20 text-center font-mono text-xs"
            @change="store.setAutoLockMinutes(autoLockMins)"
          />
          <span class="font-mono text-xs text-[var(--text-muted)]">{{ t('minutesUnit') }}</span>
        </div>
      </div>

      <div class="flex flex-wrap gap-2.5 border-t border-[var(--border-card)] pt-4">
        <button
          type="button"
          class="btn-ghost px-3.5 py-2 text-xs"
          @click="handleExportBackup"
        >
          <Download class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{{ t('exportVaultBtn') }}</span>
        </button>

        <button
          v-if="store.activeProfile.value?.mode === 'hd'"
          type="button"
          class="btn-ghost px-3.5 py-2 text-xs"
          @click="openSeedDialog"
        >
          <KeyRound class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{{ t('revealSeedBtn') }}</span>
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-[var(--status-danger-bg)] px-3.5 py-2 text-xs font-bold text-[var(--status-danger)] transition-opacity hover:opacity-90"
          @click="wipeDialogRef?.showModal()"
        >
          <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
          <span>{{ t('wipeWalletBtn') }}</span>
        </button>
      </div>
    </section>

    <!-- Reveal Seed Modal -->
    <dialog ref="seedDialogRef" closedby="any" aria-labelledby="seed-reveal-title" @close="onSeedDialogClose">
      <div class="space-y-4">
        <div class="flex items-center gap-2.5 border-b border-[var(--border-card)] pb-3">
          <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--surface-elevated)] text-[var(--accent)]">
            <KeyRound class="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 id="seed-reveal-title" class="text-lg font-extrabold">{{ t('recoveryPhraseTitle') }}</h2>
        </div>

        <form v-if="!revealedSeed" class="space-y-3" @submit.prevent="verifyAndRevealSeed">
          <label for="seed-check-pw" class="block text-xs font-semibold">{{ t('passwordLabel') }}</label>
          <input
            id="seed-check-pw"
            v-model="seedConfirmPw"
            type="password"
            required
            autofocus
            class="wallet-input"
          />
          <p v-if="seedErr" role="alert" class="text-xs font-medium text-[var(--status-danger)]">{{ seedErr }}</p>
          <div class="flex justify-end gap-2 pt-1">
            <button
              type="button"
              class="btn-ghost px-4 py-2 text-xs"
              @click="seedDialogRef?.close('cancel')"
            >
              {{ t('cancelBtn') }}
            </button>
            <button type="submit" class="btn-cobalt px-4 py-2 text-xs">
              {{ t('revealSeedBtn') }}
            </button>
          </div>
        </form>

        <div v-else class="space-y-3">
          <p class="rounded-xl border border-[var(--border-card)] bg-[var(--surface-elevated)] p-3.5 font-mono text-xs leading-relaxed">
            {{ revealedSeed }}
          </p>
          <button
            type="button"
            autofocus
            class="btn-cobalt w-full px-4 py-2.5 text-xs"
            @click="seedDialogRef?.close('done')"
          >
            <ShieldCheck class="h-4 w-4" aria-hidden="true" />
            <span>{{ t('closeBtn') }}</span>
          </button>
        </div>
      </div>
    </dialog>

    <!-- Wipe Confirmation Modal -->
    <dialog ref="wipeDialogRef" closedby="any" aria-labelledby="wipe-settings-title" @close="onWipeClose">
      <div class="space-y-4">
        <div class="flex items-center gap-2.5 border-b border-[var(--border-card)] pb-3">
          <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger)]">
            <AlertTriangle class="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 id="wipe-settings-title" class="text-lg font-bold text-[var(--status-danger)]">
            {{ t('wipeDialogTitle') }}
          </h2>
        </div>

        <p class="text-sm leading-relaxed text-[var(--text-secondary)]">
          {{ t('wipeDialogDesc') }}
        </p>

        <form method="dialog" class="flex justify-end gap-2 pt-1">
          <button
            value="cancel"
            autofocus
            class="btn-ghost px-4 py-2 text-sm"
          >
            {{ t('cancelBtn') }}
          </button>
          <button
            value="wipe"
            class="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700"
          >
            {{ t('wipeConfirmBtn') }}
          </button>
        </form>
      </div>
    </dialog>
  </div>
</template>
