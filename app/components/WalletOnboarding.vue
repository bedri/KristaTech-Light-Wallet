<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import type { NetworkId } from '@kristatech/sdk';
import {
  AlertTriangle,
  Eye,
  Key,
  KeyRound,
  RotateCcw,
  ShieldCheck,
  Sparkles
} from 'lucide-vue-next';
import { useWalletI18n } from '~/composables/useWalletI18n';
import { useWalletStore } from '~/composables/useWalletStore';

const { t } = useWalletI18n();
const store = useWalletStore();

const mode = ref<'create' | 'restore' | 'watch'>('create');
const network = ref<NetworkId>('mainnet');
const walletName = ref('KRISTA Lite');
const busy = ref(false);
const errorMsg = ref('');

// Create wallet fields
const wordCount = ref<12 | 24>(12);
const password = ref('');
const passwordConfirm = ref('');
const createdMnemonic = ref('');
const backupConfirmed = ref(false);
const mnemonicDialogRef = ref<HTMLDialogElement | null>(null);

// Restore wallet fields
const restoreSub = ref<'mnemonic' | 'key'>('mnemonic');
const restoreMnemonic = ref('');
const restorePassphrase = ref('');
const restoreKeyInput = ref('');
const restoreBip38Pass = ref('');
const restorePassword = ref('');

// Watch-only fields
const watchInput = ref('');

const modes: ReadonlyArray<'create' | 'restore' | 'watch'> = ['create', 'restore', 'watch'];

const onModeKeydown = (e: KeyboardEvent) => {
  const idx = modes.indexOf(mode.value);
  if (e.key === 'ArrowRight') {
    e.preventDefault();
    const next = modes[(idx + 1) % modes.length]!;
    mode.value = next;
    errorMsg.value = '';
    document.getElementById(`onboard-tab-${next}`)?.focus();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    const next = modes[(idx - 1 + modes.length) % modes.length]!;
    mode.value = next;
    errorMsg.value = '';
    document.getElementById(`onboard-tab-${next}`)?.focus();
  }
};

const handleCreate = async () => {
  errorMsg.value = '';
  if (password.value.length < 8) {
    errorMsg.value = t('ruleMinLen');
    return;
  }
  if (password.value !== passwordConfirm.value) {
    errorMsg.value = t('ruleMismatch');
    return;
  }
  busy.value = true;
  try {
    const mnemonic = await store.createNewHdWallet({
      label: walletName.value,
      password: password.value,
      network: network.value,
      wordCount: wordCount.value
    });
    createdMnemonic.value = mnemonic;
    backupConfirmed.value = false;
    password.value = '';
    passwordConfirm.value = '';
    mnemonicDialogRef.value?.showModal();
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
};

const finishCreateBackup = () => {
  if (!backupConfirmed.value) return;
  createdMnemonic.value = '';
  mnemonicDialogRef.value?.close('confirmed');
};

const handleRestore = async () => {
  errorMsg.value = '';
  if (restorePassword.value.length < 8) {
    errorMsg.value = t('ruleMinLen');
    return;
  }
  busy.value = true;
  try {
    if (restoreSub.value === 'mnemonic') {
      await store.restoreMnemonicWallet({
        label: walletName.value || 'Restored KRISTA',
        mnemonic: restoreMnemonic.value,
        passphrase: restorePassphrase.value,
        password: restorePassword.value,
        network: network.value
      });
    } else {
      await store.restoreKeyWallet({
        label: walletName.value || 'Imported KRISTA Key',
        keyInput: restoreKeyInput.value,
        bip38Passphrase: restoreBip38Pass.value,
        password: restorePassword.value,
        network: network.value
      });
    }
    restoreMnemonic.value = '';
    restorePassphrase.value = '';
    restoreKeyInput.value = '';
    restoreBip38Pass.value = '';
    restorePassword.value = '';
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
};

onBeforeUnmount(() => {
  password.value = '';
  passwordConfirm.value = '';
  createdMnemonic.value = '';
  restoreMnemonic.value = '';
  restorePassphrase.value = '';
  restoreKeyInput.value = '';
  restoreBip38Pass.value = '';
  restorePassword.value = '';
});

const handleWatchOnly = async () => {
  errorMsg.value = '';
  busy.value = true;
  try {
    await store.addWatchOnlyWallet({
      label: walletName.value || 'Watch-Only KRISTA',
      input: watchInput.value,
      network: network.value
    });
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
};
</script>

<template>
  <div class="w-full max-w-xl">
    <div class="vault-hero p-6 sm:p-8">
      <div
        aria-hidden="true"
        class="vault-hero-glow-cobalt pointer-events-none absolute -top-24 -left-16 h-64 w-64 rounded-full blur-3xl"
      />

      <!-- Header -->
      <div class="relative z-10 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-card)] pb-5">
        <div class="flex items-center gap-3">
          <div class="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-card)] bg-[var(--surface-elevated)]">
            <img src="/logo.svg" alt="KristaTech Logo" class="h-6 w-6" />
          </div>
          <div>
            <h1 class="text-xl font-extrabold tracking-tight">{{ t('appName') }}</h1>
            <p class="text-xs text-[var(--text-muted)]">{{ t('appTagline') }}</p>
          </div>
        </div>

        <span class="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-[var(--status-ok-bg)] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--status-ok)]">
          <ShieldCheck class="h-3.5 w-3.5" aria-hidden="true" />
          AES-256-GCM
        </span>
      </div>

      <!-- Setup Mode Tabs (Single-Row Accessible Tablist) -->
      <div
        role="tablist"
        aria-label="Wallet onboarding mode"
        class="tab-strip relative z-10 mt-3 border-b border-[var(--border-card)]"
        @keydown="onModeKeydown"
      >
        <button
          id="onboard-tab-create"
          type="button"
          role="tab"
          :aria-selected="mode === 'create'"
          :tabindex="mode === 'create' ? 0 : -1"
          @click="mode = 'create'; errorMsg = ''"
        >
          <Sparkles class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{{ t('createTab') }}</span>
        </button>

        <button
          id="onboard-tab-restore"
          type="button"
          role="tab"
          :aria-selected="mode === 'restore'"
          :tabindex="mode === 'restore' ? 0 : -1"
          @click="mode = 'restore'; errorMsg = ''"
        >
          <RotateCcw class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{{ t('restoreTab') }}</span>
        </button>

        <button
          id="onboard-tab-watch"
          type="button"
          role="tab"
          :aria-selected="mode === 'watch'"
          :tabindex="mode === 'watch' ? 0 : -1"
          @click="mode = 'watch'; errorMsg = ''"
        >
          <Eye class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{{ t('watchOnlyTab') }}</span>
        </button>
      </div>

      <!-- Shared Label & Network -->
      <div class="relative z-10 mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label for="onboard-name" class="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {{ t('walletNameLabel') }}
          </label>
          <input id="onboard-name" v-model="walletName" type="text" class="wallet-input mt-1.5" />
        </div>

        <div>
          <label for="onboard-network" class="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {{ t('networkLabel') }}
          </label>
          <select id="onboard-network" v-model="network" class="wallet-input mt-1.5 font-mono text-xs">
            <option value="mainnet">Mainnet (KT...)</option>
            <option value="testnet">Testnet (kt...)</option>
            <option value="regtest">Regtest (Local)</option>
          </select>
        </div>
      </div>

      <!-- Create Flow -->
      <form v-if="mode === 'create'" class="relative z-10 mt-5 space-y-4" @submit.prevent="handleCreate">
        <div class="grid grid-cols-2 gap-3">
          <label
            for="onboard-words-12"
            class="flex cursor-pointer items-center justify-center gap-2 rounded-xl border p-3 text-sm font-semibold transition-colors"
            :class="wordCount === 12 ? 'border-[var(--accent)] bg-[var(--surface-elevated)] text-[var(--accent)]' : 'border-[var(--border-card)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]'"
          >
            <input id="onboard-words-12" v-model="wordCount" name="wordCount" type="radio" :value="12" class="accent-[var(--accent)]" />
            <span>{{ t('wordCount12') }}</span>
          </label>
          <label
            for="onboard-words-24"
            class="flex cursor-pointer items-center justify-center gap-2 rounded-xl border p-3 text-sm font-semibold transition-colors"
            :class="wordCount === 24 ? 'border-[var(--accent)] bg-[var(--surface-elevated)] text-[var(--accent)]' : 'border-[var(--border-card)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]'"
          >
            <input id="onboard-words-24" v-model="wordCount" name="wordCount" type="radio" :value="24" class="accent-[var(--accent)]" />
            <span>{{ t('wordCount24') }}</span>
          </label>
        </div>

        <div class="field-group">
          <label for="create-pw" class="block text-sm font-semibold">{{ t('passwordLabel') }}</label>
          <p id="create-pw-rules" class="field-hint password-rules mt-0.5">
            {{ t('passwordRulesTitle') }} {{ t('ruleMinLen') }}
          </p>
          <input
            id="create-pw"
            v-model="password"
            type="password"
            required
            minlength="8"
            autocomplete="new-password"
            aria-describedby="create-pw-rules"
            data-error="create-pw-err"
            class="wallet-input"
          />
          <div id="create-pw-err" class="error-msg">{{ t('ruleMinLen') }}</div>
        </div>

        <div>
          <label for="create-pw2" class="block text-sm font-semibold">{{ t('passwordConfirmLabel') }}</label>
          <input
            id="create-pw2"
            v-model="passwordConfirm"
            type="password"
            required
            minlength="8"
            autocomplete="new-password"
            data-error="create-pw2-err"
            class="wallet-input mt-1"
          />
          <div id="create-pw2-err" class="error-msg">{{ t('ruleMismatch') }}</div>
        </div>

        <p
          v-if="errorMsg"
          role="alert"
          class="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertTriangle class="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{{ errorMsg }}</span>
        </p>

        <button
          type="submit"
          :disabled="busy"
          class="btn-cobalt w-full px-4 py-3 text-sm disabled:opacity-50"
        >
          <ShieldCheck class="h-4 w-4" aria-hidden="true" />
          <span>{{ t('createWalletBtn') }}</span>
        </button>
      </form>

      <!-- Restore Flow -->
      <form v-else-if="mode === 'restore'" class="relative z-10 mt-5 space-y-4" @submit.prevent="handleRestore">
        <div class="flex flex-wrap gap-2 text-xs font-semibold">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 transition-colors"
            :class="restoreSub === 'mnemonic' ? 'border-[var(--accent)] bg-[var(--surface-elevated)] text-[var(--accent)]' : 'border-[var(--border-card)] text-[var(--text-muted)]'"
            @click="restoreSub = 'mnemonic'"
          >
            <KeyRound class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{{ t('restoreModeMnemonic') }}</span>
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 transition-colors"
            :class="restoreSub === 'key' ? 'border-[var(--accent)] bg-[var(--surface-elevated)] text-[var(--accent)]' : 'border-[var(--border-card)] text-[var(--text-muted)]'"
            @click="restoreSub = 'key'"
          >
            <Key class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{{ t('restoreModeKey') }}</span>
          </button>
        </div>

        <template v-if="restoreSub === 'mnemonic'">
          <div>
            <label for="restore-seed" class="block text-sm font-semibold">{{ t('mnemonicInputLabel') }}</label>
            <span id="restore-seed-hint" class="field-hint">{{ t('mnemonicHint') }}</span>
            <textarea
              id="restore-seed"
              v-model="restoreMnemonic"
              rows="3"
              required
              autocomplete="off"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              aria-describedby="restore-seed-hint"
              class="wallet-input font-mono text-xs"
            />
          </div>
          <div>
            <label for="restore-passphrase" class="block text-sm font-semibold">{{ t('passphraseOptional') }}</label>
            <input id="restore-passphrase" v-model="restorePassphrase" type="password" autocomplete="off" class="wallet-input mt-1" />
          </div>
        </template>

        <template v-else>
          <div>
            <label for="restore-key" class="block text-sm font-semibold">{{ t('keyInputLabel') }}</label>
            <span id="restore-key-hint" class="field-hint">{{ t('keyInputHint') }}</span>
            <input
              id="restore-key"
              v-model="restoreKeyInput"
              type="password"
              required
              autocomplete="off"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              aria-describedby="restore-key-hint"
              class="wallet-input font-mono text-xs"
            />
          </div>
          <div>
            <label for="restore-bip38" class="block text-sm font-semibold">{{ t('bip38PassLabel') }}</label>
            <input id="restore-bip38" v-model="restoreBip38Pass" type="password" class="wallet-input mt-1" />
          </div>
        </template>

        <div>
          <label for="restore-pw" class="block text-sm font-semibold">{{ t('passwordLabel') }}</label>
          <span id="restore-pw-hint" class="field-hint">{{ t('ruleMinLen') }}</span>
          <input
            id="restore-pw"
            v-model="restorePassword"
            type="password"
            required
            minlength="8"
            autocomplete="new-password"
            aria-describedby="restore-pw-hint"
            data-error="restore-pw-err"
            class="wallet-input"
          />
          <div id="restore-pw-err" class="error-msg">{{ t('ruleMinLen') }}</div>
        </div>

        <p
          v-if="errorMsg"
          role="alert"
          class="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertTriangle class="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{{ errorMsg }}</span>
        </p>

        <button
          type="submit"
          :disabled="busy"
          class="btn-cobalt w-full px-4 py-3 text-sm disabled:opacity-50"
        >
          <RotateCcw class="h-4 w-4" aria-hidden="true" />
          <span>{{ t('restoreWalletBtn') }}</span>
        </button>
      </form>

      <!-- Watch-Only Flow -->
      <form v-else class="relative z-10 mt-5 space-y-4" @submit.prevent="handleWatchOnly">
        <div>
          <label for="watch-input" class="block text-sm font-semibold">{{ t('watchInputLabel') }}</label>
          <span id="watch-hint" class="field-hint">{{ t('watchInputHint') }}</span>
          <textarea
            id="watch-input"
            v-model="watchInput"
            rows="3"
            required
            aria-describedby="watch-hint"
            class="wallet-input font-mono text-xs"
          />
        </div>

        <p
          v-if="errorMsg"
          role="alert"
          class="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
        >
          <AlertTriangle class="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{{ errorMsg }}</span>
        </p>

        <button
          type="submit"
          :disabled="busy"
          class="btn-coral w-full px-4 py-3 text-sm disabled:opacity-50"
        >
          <Eye class="h-4 w-4" aria-hidden="true" />
          <span>{{ t('watchAddBtn') }}</span>
        </button>
      </form>
    </div>

    <!-- Recovery Phrase Modal (Mandatory Offline Confirmation) -->
    <dialog ref="mnemonicDialogRef" closedby="none" aria-labelledby="seed-backup-title">
      <div class="space-y-4">
        <div class="flex items-center gap-2.5">
          <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--status-warn-bg)] text-[var(--status-warn)]">
            <KeyRound class="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 id="seed-backup-title" class="text-lg font-extrabold">{{ t('recoveryPhraseTitle') }}</h2>
        </div>

        <div class="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-[var(--status-warn-bg)] p-3 text-xs leading-relaxed text-[var(--status-warn)]">
          <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{{ t('recoveryPhraseWarn') }}</p>
        </div>

        <div class="grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-card)] bg-[var(--surface-elevated)] p-3 font-mono text-xs sm:grid-cols-3">
          <div
            v-for="(word, idx) in createdMnemonic.split(' ')"
            :key="idx"
            class="rounded-md border border-[var(--border-card)] bg-[var(--surface-card)] px-2.5 py-1.5"
          >
            <span class="mr-1.5 text-[var(--text-muted)]">{{ idx + 1 }}.</span>
            <span class="font-semibold text-[var(--text-main)]">{{ word }}</span>
          </div>
        </div>

        <label for="onboard-backup-confirm" class="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[var(--border-card)] bg-[var(--surface-subtle)] p-3 text-sm">
          <input id="onboard-backup-confirm" v-model="backupConfirmed" name="backupConfirmed" type="checkbox" class="accent-[var(--accent)]" />
          <span>{{ t('backupConfirmCheck') }}</span>
        </label>

        <button
          type="button"
          :disabled="!backupConfirmed"
          class="btn-cobalt w-full px-4 py-2.5 text-sm disabled:opacity-40"
          @click="finishCreateBackup"
        >
          <ShieldCheck class="h-4 w-4" aria-hidden="true" />
          <span>{{ t('closeBtn') }}</span>
        </button>
      </div>
    </dialog>
  </div>
</template>
