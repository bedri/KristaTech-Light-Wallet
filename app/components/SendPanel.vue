<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { sanitizeExplorerBrowserUrl, satoshisToKrista, type SignedTransaction } from '@kristatech/sdk';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Gauge,
  Lock,
  ShieldCheck,
  SlidersHorizontal
} from 'lucide-vue-next';
import { useWalletI18n } from '~/composables/useWalletI18n';
import { useWalletStore } from '~/composables/useWalletStore';
import { attachDialogLightDismiss } from '~/utils/formAriaSync';
import { parseRecipientOrUri, prepareAndSignSend } from '~/utils/walletCore';

const { t } = useWalletI18n();
const store = useWalletStore();

const recipient = ref('');
const amount = ref('');
const subtractFee = ref(false);
const feeTier = ref<'economy' | 'standard' | 'fast'>('standard');
const showAdvanced = ref(false);
const opReturnMemo = ref('');
const polLockHeightStr = ref('');

const errorMsg = ref('');
const broadcastSuccessTxid = ref('');
const busy = ref(false);

const pendingPreview = ref<{
  signed: SignedTransaction;
  destinationAddress: string;
  opReturn1000xWarning: boolean;
  polLockHeight: number | null;
} | null>(null);

const confirmDialogRef = ref<HTMLDialogElement | null>(null);
let detachDismiss: (() => void) | null = null;

const handleRecipientBlur = () => {
  const prof = store.activeProfile.value;
  if (!prof || !recipient.value.trim().toLowerCase().startsWith('kristatech:')) return;
  try {
    const parsed = parseRecipientOrUri(recipient.value, prof.network);
    if (parsed.amountFromUri && !amount.value.trim()) {
      amount.value = parsed.amountFromUri;
    }
  } catch {}
};

const fillMax = () => {
  const spendable = store.snapshot.value?.spendableSatoshis ?? 0n;
  amount.value = satoshisToKrista(spendable);
  subtractFee.value = true;
};

const selectedFeeRate = computed(() => {
  const f = store.snapshot.value?.fees;
  if (!f) return undefined;
  if (feeTier.value === 'economy') return f.economySatPerKb;
  if (feeTier.value === 'fast') return f.fastSatPerKb;
  return f.standardSatPerKb;
});

const formatSatPerVb = (satPerKb?: bigint): string => {
  if (satPerKb === undefined) return '—';
  const v = Number(satPerKb) / 1000;
  return `${v >= 10 ? v.toFixed(1) : v.toFixed(2).replace(/0$/, '')} sat/vB`;
};

const handleReview = () => {
  errorMsg.value = '';
  broadcastSuccessTxid.value = '';
  const prof = store.activeProfile.value;
  const sess = store.session.value;
  const snap = store.snapshot.value;
  if (!prof || !sess || !snap) return;

  try {
    const lockH = polLockHeightStr.value.trim()
      ? Number.parseInt(polLockHeightStr.value.trim(), 10)
      : undefined;
    if (polLockHeightStr.value.trim() && (!Number.isInteger(lockH) || (lockH ?? 0) <= snap.tip.height)) {
      throw new Error(`PoL lock height must exceed current tip (#${snap.tip.height})`);
    }

    const changeAddr = store.activeAddresses.value.p2pkh[0] ?? store.activeAddresses.value.all[0];
    if (!changeAddr) throw new Error('No change address available');

    const res = prepareAndSignSend({
      network: prof.network,
      session: sess,
      utxos: snap.utxos,
      recipientInput: recipient.value,
      amountStr: amount.value,
      subtractFee: subtractFee.value,
      feeRatePerKb: selectedFeeRate.value,
      changeAddress: changeAddr,
      currentHeight: snap.tip.height,
      opReturnMemo: opReturnMemo.value,
      lockHeight: lockH,
      receiveCount: prof.receiveCount,
      taprootCount: prof.taprootCount
    });

    pendingPreview.value = res;
    confirmDialogRef.value?.showModal();
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : String(err);
  }
};

const onConfirmClose = () => {
  if (confirmDialogRef.value) confirmDialogRef.value.returnValue = '';
};

const handleBroadcast = async () => {
  if (!pendingPreview.value) return;
  busy.value = true;
  errorMsg.value = '';
  try {
    await store.verifySelectedTransactionInputs(pendingPreview.value.signed);
    const txid = await store.broadcastRawTx(pendingPreview.value.signed.hex);
    broadcastSuccessTxid.value = txid;
    confirmDialogRef.value?.close('sent');
    pendingPreview.value = null;
    recipient.value = '';
    amount.value = '';
    opReturnMemo.value = '';
    polLockHeightStr.value = '';
    subtractFee.value = false;
    store.showToast(t('txBroadcastSuccess', { txid }), 'ok');
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : String(err);
    confirmDialogRef.value?.close('error');
  } finally {
    busy.value = false;
  }
};

const explorerTxUrl = computed(() => {
  const base = sanitizeExplorerBrowserUrl(
    store.activeProfile.value?.endpoints.explorerBrowserUrl,
    store.activeProfile.value?.network ?? 'mainnet'
  );
  return base && broadcastSuccessTxid.value ? `${base}/tx/${encodeURIComponent(broadcastSuccessTxid.value)}` : '';
});

onMounted(() => {
  if (confirmDialogRef.value) {
    detachDismiss = attachDialogLightDismiss(confirmDialogRef.value);
  }
});

onBeforeUnmount(() => {
  detachDismiss?.();
});
</script>

<template>
  <section class="card-surface p-5 sm:p-7">
    <!-- Header -->
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-card)] pb-4">
      <div class="flex items-center gap-3">
        <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--brand-coral)]/30 bg-[var(--brand-coral)]/12 text-[var(--accent-coral)]">
          <ArrowUpRight class="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h2 class="text-lg font-extrabold tracking-tight">{{ t('quickSend') }}</h2>
          <p class="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <ShieldCheck class="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
            <span>{{ t('protectedUtxoNote') }}</span>
          </p>
        </div>
      </div>

      <div class="rounded-lg border border-[var(--border-card)] bg-[var(--surface-subtle)] px-3 py-1.5 text-right font-mono">
        <span class="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
          {{ t('spendableBalance') }}
        </span>
        <span class="text-xs font-bold tabular-nums text-[var(--text-main)]">
          {{ satoshisToKrista(store.snapshot.value?.spendableSatoshis ?? 0n) }} KRISTA
        </span>
      </div>
    </div>

    <form class="mt-5 space-y-5" @submit.prevent="handleReview">
      <div>
        <label for="send-recipient" class="block text-sm font-semibold">{{ t('recipientLabel') }}</label>
        <span id="send-recipient-hint" class="field-hint">{{ t('recipientHint') }}</span>
        <input
          id="send-recipient"
          v-model="recipient"
          type="text"
          required
          aria-describedby="send-recipient-hint"
          data-error="send-recipient-err"
          placeholder="KT... / kt1q... / kt1p... / kristatech:..."
          class="wallet-input font-mono text-xs sm:text-sm"
          @blur="handleRecipientBlur"
        />
        <div id="send-recipient-err" class="error-msg">{{ t('recipientError') }}</div>
      </div>

      <div>
        <div class="flex items-center justify-between gap-2">
          <label for="send-amount" class="block text-sm font-semibold">{{ t('amountLabel') }}</label>
          <button
            type="button"
            class="rounded-md border border-[var(--border-card)] bg-[var(--surface-elevated)] px-2.5 py-1 font-mono text-[11px] font-bold text-[var(--accent)] transition-colors hover:border-[var(--accent)]"
            @click="fillMax"
          >
            {{ t('maxBtn') }} ({{ satoshisToKrista(store.snapshot.value?.spendableSatoshis ?? 0n) }})
          </button>
        </div>
        <input
          id="send-amount"
          v-model="amount"
          type="text"
          inputmode="decimal"
          required
          pattern="^[0-9]+(\.[0-9]{1,8})?$"
          data-error="send-amount-err"
          placeholder="0.00000000"
          class="wallet-input mt-1.5 font-mono text-base font-bold tabular-nums"
        />
        <div id="send-amount-err" class="error-msg">{{ t('amountError') }}</div>
      </div>

      <div>
        <div class="flex items-center gap-2 text-sm font-semibold">
          <Gauge class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>{{ t('feeTierLabel') }}</span>
        </div>

        <div class="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <label
            class="flex cursor-pointer items-center justify-between rounded-xl border p-3 transition-colors"
            :class="feeTier === 'economy' ? 'border-[var(--accent)] bg-[var(--surface-elevated)]' : 'border-[var(--border-card)] bg-[var(--surface-subtle)]'"
          >
            <span class="flex items-center gap-2 text-xs font-semibold">
              <input v-model="feeTier" type="radio" value="economy" class="accent-[var(--accent)]" />
              <span>{{ t('feeEconomy') }}</span>
            </span>
            <span class="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              {{ formatSatPerVb(store.snapshot.value?.fees.economySatPerKb) }}
            </span>
          </label>

          <label
            class="flex cursor-pointer items-center justify-between rounded-xl border p-3 transition-colors"
            :class="feeTier === 'standard' ? 'border-[var(--accent)] bg-[var(--surface-elevated)]' : 'border-[var(--border-card)] bg-[var(--surface-subtle)]'"
          >
            <span class="flex items-center gap-2 text-xs font-semibold">
              <input v-model="feeTier" type="radio" value="standard" class="accent-[var(--accent)]" />
              <span>{{ t('feeStandard') }}</span>
            </span>
            <span class="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              {{ formatSatPerVb(store.snapshot.value?.fees.standardSatPerKb) }}
            </span>
          </label>

          <label
            class="flex cursor-pointer items-center justify-between rounded-xl border p-3 transition-colors"
            :class="feeTier === 'fast' ? 'border-[var(--accent)] bg-[var(--surface-elevated)]' : 'border-[var(--border-card)] bg-[var(--surface-subtle)]'"
          >
            <span class="flex items-center gap-2 text-xs font-semibold">
              <input v-model="feeTier" type="radio" value="fast" class="accent-[var(--accent)]" />
              <span>{{ t('feeFast') }}</span>
            </span>
            <span class="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              {{ formatSatPerVb(store.snapshot.value?.fees.fastSatPerKb) }}
            </span>
          </label>
        </div>
      </div>

      <div>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
          :aria-expanded="showAdvanced"
          @click="showAdvanced = !showAdvanced"
        >
          <SlidersHorizontal class="h-3.5 w-3.5" aria-hidden="true" />
          <span>{{ t('advancedOptions') }}</span>
          <ChevronUp v-if="showAdvanced" class="h-3.5 w-3.5" aria-hidden="true" />
          <ChevronDown v-else class="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <div
          v-if="showAdvanced"
          class="mt-3 space-y-4 rounded-xl border border-[var(--border-card)] bg-[var(--surface-subtle)] p-4"
        >
          <div>
            <label for="send-opret" class="block text-xs font-semibold">{{ t('opReturnMemoLabel') }}</label>
            <input
              id="send-opret"
              v-model="opReturnMemo"
              type="text"
              maxlength="200"
              class="wallet-input mt-1.5 font-mono text-xs"
            />
            <p
              v-if="opReturnMemo.trim()"
              class="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-[var(--status-warn-bg)] p-2.5 text-xs text-[var(--status-warn)]"
            >
              <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{{ t('opReturn1000xWarn') }}</span>
            </p>
          </div>

          <div>
            <div class="flex items-center gap-2">
              <Lock class="h-3.5 w-3.5 text-[var(--status-warn)]" aria-hidden="true" />
              <label for="send-pol" class="text-xs font-semibold">{{ t('polLockHeightLabel') }}</label>
              <TermBadge term-id="cltv" />
            </div>
            <span id="send-pol-hint" class="field-hint mt-1">
              {{ t('polLockHint', { tip: store.snapshot.value?.tip.height ?? 0 }) }}
            </span>
            <input
              id="send-pol"
              v-model="polLockHeightStr"
              type="number"
              min="1"
              aria-describedby="send-pol-hint"
              class="wallet-input font-mono text-xs"
            />
          </div>
        </div>
      </div>

      <p
        v-if="errorMsg"
        role="alert"
        class="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]"
      >
        <AlertTriangle class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{{ errorMsg }}</span>
      </p>

      <div
        v-if="broadcastSuccessTxid"
        class="flex flex-col gap-1.5 rounded-xl border border-emerald-500/35 bg-[var(--status-ok-bg)] p-3.5 text-xs text-[var(--status-ok)]"
      >
        <p class="flex items-center gap-2 font-semibold">
          <CheckCircle2 class="h-4 w-4 shrink-0" aria-hidden="true" />
          <span class="break-all">{{ t('txBroadcastSuccess', { txid: broadcastSuccessTxid }) }}</span>
        </p>
        <a
          v-if="explorerTxUrl"
          :href="explorerTxUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1 font-bold underline"
        >
          <span>{{ t('openInExplorer') }}</span>
          <ExternalLink class="h-3 w-3" aria-hidden="true" />
        </a>
      </div>

      <button type="submit" class="btn-coral w-full px-4 py-3 text-sm">
        <span>{{ t('reviewSendBtn') }}</span>
        <ArrowUpRight class="h-4 w-4" aria-hidden="true" />
      </button>
    </form>

    <!-- Local Sign & Broadcast Confirmation Modal -->
    <dialog ref="confirmDialogRef" closedby="any" aria-labelledby="confirm-tx-title" @close="onConfirmClose">
      <div v-if="pendingPreview" class="space-y-4">
        <div class="flex items-center gap-2.5 border-b border-[var(--border-card)] pb-3">
          <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--brand-coral)]/15 text-[var(--accent-coral)]">
            <ShieldCheck class="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 id="confirm-tx-title" class="text-lg font-extrabold">{{ t('confirmTxTitle') }}</h2>
        </div>

        <dl class="space-y-2.5 rounded-xl border border-[var(--border-card)] bg-[var(--surface-elevated)] p-4 text-xs">
          <div class="flex justify-between gap-3">
            <dt class="text-[var(--text-muted)]">{{ t('confirmDestLabel') }}</dt>
            <dd class="break-all text-right font-mono font-semibold text-[var(--text-main)]">
              {{ pendingPreview.destinationAddress }}
            </dd>
          </div>
          <div class="flex justify-between gap-3">
            <dt class="text-[var(--text-muted)]">{{ t('confirmAmountLabel') }}</dt>
            <dd class="font-mono font-bold tabular-nums text-[var(--text-main)]">
              {{ satoshisToKrista(pendingPreview.signed.outputSumSatoshis - pendingPreview.signed.changeSatoshis) }} KRISTA
            </dd>
          </div>
          <div class="flex justify-between gap-3">
            <dt class="text-[var(--text-muted)]">{{ t('confirmFeeLabel') }}</dt>
            <dd class="font-mono font-semibold tabular-nums">
              {{ satoshisToKrista(pendingPreview.signed.feeSatoshis) }} KRISTA ({{ pendingPreview.signed.size }} B)
            </dd>
          </div>
          <div class="flex justify-between gap-3">
            <dt class="text-[var(--text-muted)]">{{ t('confirmChangeLabel') }}</dt>
            <dd class="font-mono tabular-nums">
              {{ satoshisToKrista(pendingPreview.signed.changeSatoshis) }} KRISTA
            </dd>
          </div>
          <div v-if="pendingPreview.polLockHeight" class="flex justify-between gap-3 text-[var(--status-warn)]">
            <dt class="flex items-center gap-1 font-semibold">
              <Lock class="h-3.5 w-3.5" aria-hidden="true" />
              <span>PoL CLTV Lock</span>
            </dt>
            <dd class="font-mono font-bold">#{{ pendingPreview.polLockHeight }}</dd>
          </div>
        </dl>

        <p
          v-if="pendingPreview.opReturn1000xWarning"
          class="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn)]"
        >
          <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{{ t('opReturn1000xWarn') }}</span>
        </p>

        <div class="flex justify-end gap-2 pt-1">
          <button
            type="button"
            autofocus
            class="btn-ghost px-4 py-2 text-sm"
            @click="confirmDialogRef?.close('cancel')"
          >
            {{ t('cancelBtn') }}
          </button>
          <button
            type="button"
            :disabled="busy"
            class="btn-coral px-4 py-2 text-sm disabled:opacity-50"
            @click="handleBroadcast"
          >
            <ArrowUpRight class="h-4 w-4" aria-hidden="true" />
            <span>{{ t('signAndBroadcastBtn') }}</span>
          </button>
        </div>
      </div>
    </dialog>
  </section>
</template>
