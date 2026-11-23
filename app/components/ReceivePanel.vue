<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue';
import QRCode from 'qrcode';
import { formatPaymentUri } from '@kristatech/sdk';
import { ArrowDownLeft, Check, Copy, Plus, QrCode, ShieldCheck } from 'lucide-vue-next';
import { useWalletI18n } from '~/composables/useWalletI18n';
import { useWalletStore } from '~/composables/useWalletStore';

const { t } = useWalletI18n();
const store = useWalletStore();

const kind = ref<'p2pkh' | 'taproot'>('p2pkh');
const amount = ref('');
const label = ref('');
const qrDataUrl = ref('');
const copiedField = ref<'addr' | 'uri' | null>(null);
const busyNext = ref(false);

const addressesList = computed(() =>
  kind.value === 'taproot'
    ? store.activeAddresses.value.taproot
    : store.activeAddresses.value.p2pkh
);

const activeIndex = computed({
  get: () =>
    kind.value === 'taproot' ? store.pendingTaprootIdx.value : store.pendingReceiveIdx.value,
  set: (v: number) => {
    if (kind.value === 'taproot') store.pendingTaprootIdx.value = v;
    else store.pendingReceiveIdx.value = v;
  }
});

const selectedAddress = computed(
  () => addressesList.value[activeIndex.value] ?? addressesList.value[0] ?? ''
);

const paymentUri = computed(() => {
  if (!selectedAddress.value) return '';
  return formatPaymentUri({
    address: selectedAddress.value,
    amount: amount.value.trim() || undefined,
    label: label.value.trim() || undefined
  });
});

watchEffect(async () => {
  const payload = paymentUri.value;
  if (!payload) {
    qrDataUrl.value = '';
    return;
  }
  try {
    qrDataUrl.value = await QRCode.toDataURL(payload, {
      margin: 2,
      width: 240,
      color: { dark: '#070b14', light: '#ffffff' }
    });
  } catch {
    qrDataUrl.value = '';
  }
});

const copyValue = async (text: string, which: 'addr' | 'uri') => {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    copiedField.value = which;
    setTimeout(() => {
      if (copiedField.value === which) copiedField.value = null;
    }, 1800);
  } catch {}
};

const handleNextAddress = async () => {
  busyNext.value = true;
  try {
    if (kind.value === 'taproot') await store.addNextTaprootAddress();
    else await store.addNextReceiveAddress();
  } finally {
    busyNext.value = false;
  }
};
</script>

<template>
  <section class="card-surface p-5 sm:p-7">
    <!-- Header & Script Type Selector -->
    <div class="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-card)] pb-4">
      <div class="flex items-center gap-3">
        <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--brand-cobalt)]/30 bg-[var(--surface-elevated)] text-[var(--accent)]">
          <ArrowDownLeft class="h-5 w-5" aria-hidden="true" />
        </div>
        <div class="flex items-center gap-2">
          <h2 class="text-lg font-extrabold tracking-tight">{{ t('quickReceive') }}</h2>
          <TermBadge term-id="taproot" />
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Receive address format"
        class="tab-strip"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="kind === 'p2pkh'"
          @click="kind = 'p2pkh'"
        >
          <span>{{ t('receiveStandardTitle') }}</span>
        </button>

        <button
          v-if="store.activeAddresses.value.taproot.length > 0"
          type="button"
          role="tab"
          :aria-selected="kind === 'taproot'"
          @click="kind = 'taproot'"
        >
          <span>{{ t('receiveTaprootTitle') }}</span>
        </button>
      </div>
    </div>

    <div class="mt-6 grid grid-cols-1 gap-6 md:grid-cols-[260px_1fr]">
      <!-- High-Contrast QR Vault Card -->
      <div class="flex flex-col items-center justify-center rounded-2xl border border-[var(--border-strong)] bg-white p-5 shadow-sm">
        <div class="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
          <QrCode class="h-3.5 w-3.5 text-[#46649E]" aria-hidden="true" />
          <span>{{ kind === 'taproot' ? 'TAPROOT · kt1p' : 'P2PKH' }}</span>
        </div>

        <img
          v-if="qrDataUrl"
          :src="qrDataUrl"
          :alt="selectedAddress"
          class="h-48 w-48 object-contain"
        />

        <p class="mt-3 break-all text-center font-mono text-[11px] font-semibold leading-relaxed text-slate-800">
          {{ selectedAddress }}
        </p>
      </div>

      <!-- Controls -->
      <div class="space-y-4">
        <div>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label
              for="recv-addr-select"
              class="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            >
              {{ kind === 'taproot' ? t('receiveTaprootTitle') : t('receiveStandardTitle') }}
            </label>

            <button
              v-if="store.activeProfile.value?.mode === 'hd'"
              type="button"
              :disabled="busyNext"
              class="inline-flex items-center gap-1 rounded-md border border-[var(--border-card)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)] disabled:opacity-50"
              @click="handleNextAddress"
            >
              <Plus class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{{ t('nextAddressBtn') }}</span>
            </button>
          </div>

          <select
            id="recv-addr-select"
            v-model.number="activeIndex"
            class="wallet-input mt-1.5 font-mono text-xs"
          >
            <option v-for="(addr, idx) in addressesList" :key="addr" :value="idx">
              #{{ idx }} — {{ addr }}
            </option>
          </select>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label for="recv-amt" class="block text-xs font-semibold text-[var(--text-muted)]">
              {{ t('paymentAmountOpt') }}
            </label>
            <input
              id="recv-amt"
              v-model="amount"
              type="text"
              inputmode="decimal"
              placeholder="10.0"
              class="wallet-input mt-1 font-mono"
            />
          </div>

          <div>
            <label for="recv-label" class="block text-xs font-semibold text-[var(--text-muted)]">
              {{ t('paymentLabelOpt') }}
            </label>
            <input
              id="recv-label"
              v-model="label"
              type="text"
              placeholder="KRISTA Payment"
              class="wallet-input mt-1"
            />
          </div>
        </div>

        <div class="card-subtle p-3.5">
          <div class="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            <ShieldCheck class="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
            <span>Payment URI</span>
          </div>
          <p class="break-all font-mono text-xs text-[var(--text-secondary)]">
            {{ paymentUri }}
          </p>
        </div>

        <div class="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            class="btn-cobalt px-4 py-2.5 text-sm"
            @click="copyValue(selectedAddress, 'addr')"
          >
            <Check v-if="copiedField === 'addr'" class="h-4 w-4" aria-hidden="true" />
            <Copy v-else class="h-4 w-4" aria-hidden="true" />
            <span>{{ copiedField === 'addr' ? t('copiedMsg') : `${t('copyBtn')} Address` }}</span>
          </button>

          <button
            type="button"
            class="btn-ghost px-4 py-2.5 text-sm"
            @click="copyValue(paymentUri, 'uri')"
          >
            <Check v-if="copiedField === 'uri'" class="h-4 w-4 text-[var(--status-ok)]" aria-hidden="true" />
            <Copy v-else class="h-4 w-4" aria-hidden="true" />
            <span>{{ copiedField === 'uri' ? t('copiedMsg') : `${t('copyBtn')} URI` }}</span>
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
