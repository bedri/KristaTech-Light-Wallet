<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { AlertTriangle, Lock, Trash2, Unlock } from 'lucide-vue-next';
import { useWalletI18n } from '~/composables/useWalletI18n';
import { useWalletStore } from '~/composables/useWalletStore';
import { attachDialogLightDismiss } from '~/utils/formAriaSync';

const { t } = useWalletI18n();
const store = useWalletStore();

const password = ref('');
const errorMsg = ref('');
const busy = ref(false);
const wipeDialogRef = ref<HTMLDialogElement | null>(null);
let detachDismiss: (() => void) | null = null;

const handleUnlock = async () => {
  errorMsg.value = '';
  busy.value = true;
  try {
    await store.unlock(password.value);
    password.value = '';
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errorMsg.value = /attempt|wait/i.test(msg) ? msg : t('wrongPasswordErr');
  } finally {
    busy.value = false;
  }
};

const openWipeModal = () => {
  wipeDialogRef.value?.showModal();
};

const onWipeClose = async () => {
  const rv = wipeDialogRef.value?.returnValue ?? '';
  if (wipeDialogRef.value) wipeDialogRef.value.returnValue = '';
  if (rv === 'wipe') {
    await store.wipeActiveProfile();
  }
};

onMounted(() => {
  if (wipeDialogRef.value) {
    detachDismiss = attachDialogLightDismiss(wipeDialogRef.value);
  }
});

onBeforeUnmount(() => {
  password.value = '';
  detachDismiss?.();
});
</script>

<template>
  <div class="w-full max-w-md">
    <div class="vault-hero p-6 sm:p-8">
      <div
        aria-hidden="true"
        class="vault-hero-glow-cobalt pointer-events-none absolute -top-24 -left-16 h-60 w-60 rounded-full blur-3xl"
      />

      <div class="relative z-10 flex items-center gap-3.5 border-b border-[var(--border-card)] pb-5">
        <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--accent)]">
          <Lock class="h-5 w-5" aria-hidden="true" />
        </div>
        <div class="min-w-0">
          <h1 class="text-lg font-extrabold tracking-tight">{{ t('unlockTitle') }}</h1>
          <div class="mt-1 flex items-center gap-2 font-mono text-xs text-[var(--text-muted)]">
            <span class="truncate">{{ store.activeProfile.value?.label }}</span>
            <span>•</span>
            <span class="rounded border border-[var(--border-card)] bg-[var(--surface-elevated)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--accent)]">
              {{ store.activeProfile.value?.network }}
            </span>
          </div>
        </div>
      </div>

      <form class="relative z-10 mt-6 space-y-4" @submit.prevent="handleUnlock">
        <div>
          <label for="unlock-pw" class="block text-sm font-semibold">{{ t('passwordLabel') }}</label>
          <input
            id="unlock-pw"
            v-model="password"
            type="password"
            required
            autocomplete="current-password"
            data-error="unlock-err"
            class="wallet-input mt-1.5"
          />
          <div id="unlock-err" class="error-msg">{{ t('wrongPasswordErr') }}</div>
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
          <Unlock class="h-4 w-4" aria-hidden="true" />
          <span>{{ t('unlockBtn') }}</span>
        </button>
      </form>

      <div class="relative z-10 mt-6 border-t border-[var(--border-card)] pt-4 text-center">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--status-danger)] hover:underline"
          @click="openWipeModal"
        >
          <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
          <span>{{ t('wipeWalletBtn') }}</span>
        </button>
      </div>
    </div>

    <dialog ref="wipeDialogRef" closedby="any" aria-labelledby="wipe-unlock-title" @close="onWipeClose">
      <div class="space-y-4">
        <div class="flex items-center gap-2.5">
          <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--status-danger-bg)] text-[var(--status-danger)]">
            <AlertTriangle class="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 id="wipe-unlock-title" class="text-lg font-bold text-[var(--status-danger)]">
            {{ t('wipeDialogTitle') }}
          </h2>
        </div>

        <p class="text-sm leading-relaxed text-[var(--text-secondary)]">
          {{ t('wipeDialogDesc') }}
        </p>

        <form method="dialog" class="flex justify-end gap-2 pt-2">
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
