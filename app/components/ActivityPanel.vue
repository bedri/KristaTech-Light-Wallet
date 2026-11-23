<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  getSimpleScriptLabel,
  isUtxoSpendable,
  sanitizeExplorerBrowserUrl,
  satoshisToKrista,
  type Utxo
} from '@kristatech/sdk';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  ExternalLink,
  Lock,
  Radio,
  Search,
  Shield,
  ShieldCheck,
  X
} from 'lucide-vue-next';
import { useWalletI18n } from '~/composables/useWalletI18n';
import { useWalletStore } from '~/composables/useWalletStore';

const { locale, t } = useWalletI18n();
const store = useWalletStore();

const tab = ref<'history' | 'utxos'>('history');
const searchQuery = ref('');
const verifyingTxid = ref<string | null>(null);
const copiedKey = ref<string | null>(null);

const history = computed(() => store.snapshot.value?.history ?? []);
const utxos = computed(() => store.snapshot.value?.utxos ?? []);
const tipHeight = computed(() => store.snapshot.value?.tip.height ?? 0);
const explorerBase = computed(() =>
  sanitizeExplorerBrowserUrl(
    store.activeProfile.value?.endpoints.explorerBrowserUrl,
    store.activeProfile.value?.network ?? 'mainnet'
  )
);

const filteredHistory = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return history.value;
  return history.value.filter((item) => {
    const h = item.height !== null && item.height !== undefined ? String(item.height) : 'mempool';
    return (
      item.txid.toLowerCase().includes(q) ||
      h.includes(q) ||
      (item.txType?.toLowerCase().includes(q) ?? false)
    );
  });
});

const filteredUtxos = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return utxos.value;
  return utxos.value.filter((u) => {
    const outpoint = `${u.txid}:${u.vout}`.toLowerCase();
    const h = u.blockHeight !== null && u.blockHeight !== undefined ? String(u.blockHeight) : 'mempool';
    const label = getSimpleScriptLabel(u.scriptType, locale.value).toLowerCase();
    return (
      outpoint.includes(q) ||
      (u.address?.toLowerCase().includes(q) ?? false) ||
      h.includes(q) ||
      label.includes(q)
    );
  });
});

const utxoStatusInfo = (u: Utxo): { label: string; kind: 'ok' | 'warn' | 'cobalt' } => {
  const net = store.activeProfile.value?.network ?? 'mainnet';
  if ((u.confirmations ?? 0) <= 0) {
    return { label: t('unconfirmedLabel'), kind: 'warn' };
  }
  const st = isUtxoSpendable(u, tipHeight.value, net);
  if (st.spendable) return { label: t('statusSpendable'), kind: 'ok' };
  if (st.reason === 'locked') {
    return {
      label: u.lockHeight ? t('statusLockedUntil', { h: u.lockHeight }) : 'Locked',
      kind: 'warn'
    };
  }
  return { label: t('statusImmature'), kind: 'cobalt' };
};

const handleVerifySpv = async (txid: string) => {
  verifyingTxid.value = txid;
  try {
    await store.verifyTxSpv(txid);
  } finally {
    verifyingTxid.value = null;
  }
};

const copyText = async (value: string) => {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    copiedKey.value = value;
    setTimeout(() => {
      if (copiedKey.value === value) copiedKey.value = null;
    }, 1500);
  } catch {}
};

const onTabKeydown = (e: KeyboardEvent) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    if (e.key === 'Home') tab.value = 'history';
    else if (e.key === 'End') tab.value = 'utxos';
    else tab.value = tab.value === 'history' ? 'utxos' : 'history';
    const targetId = tab.value === 'history' ? 'activity-tab-history' : 'activity-tab-utxos';
    document.getElementById(targetId)?.focus();
  }
};
</script>

<template>
  <section class="card-surface overflow-hidden">
    <!-- Header Bar: Single-Row Tabs + Live Filter -->
    <div class="flex flex-col gap-3 border-b border-[var(--border-card)] px-5 pt-3.5 pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div
        role="tablist"
        aria-label="Activity and UTXOs"
        class="tab-strip"
        @keydown="onTabKeydown"
      >
        <button
          id="activity-tab-history"
          type="button"
          role="tab"
          :aria-selected="tab === 'history'"
          :tabindex="tab === 'history' ? 0 : -1"
          @click="tab = 'history'"
        >
          <ArrowLeftRight class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>{{ t('historyTab') }}</span>
          <span class="rounded-full border border-[var(--border-card)] bg-[var(--surface-elevated)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
            {{ history.length }}
          </span>
        </button>

        <button
          id="activity-tab-utxos"
          type="button"
          role="tab"
          :aria-selected="tab === 'utxos'"
          :tabindex="tab === 'utxos' ? 0 : -1"
          @click="tab = 'utxos'"
        >
          <Coins class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>{{ t('utxosTab') }}</span>
          <span class="rounded-full border border-[var(--border-card)] bg-[var(--surface-elevated)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
            {{ utxos.length }}
          </span>
        </button>
      </div>

      <div class="relative mb-3 flex items-center sm:mb-2">
        <Search class="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
        <input
          id="activity-filter"
          v-model="searchQuery"
          name="activityFilter"
          type="search"
          aria-label="Filter transactions or outpoints"
          placeholder="TXID / outpoint / #height..."
          class="wallet-input !h-8 !py-1 !pl-8 !pr-8 font-mono text-xs sm:w-72"
        />
        <button
          v-if="searchQuery"
          type="button"
          aria-label="Clear filter"
          class="absolute right-2 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-main)]"
          @click="searchQuery = ''"
        >
          <X class="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>

    <div class="p-4 sm:p-5">
      <!-- Transaction History Panel -->
      <div
        v-if="tab === 'history'"
        role="tabpanel"
        aria-labelledby="activity-tab-history"
        tabindex="0"
        class="table-wrapper"
      >
        <p v-if="filteredHistory.length === 0" class="p-8 text-center text-sm text-[var(--text-muted)]">
          {{ t('noHistoryYet') }}
        </p>

        <table
          v-else
          class="wallet-table"
          :style="{
            '--label-2': JSON.stringify(t('colAmount')),
            '--label-3': JSON.stringify(t('colHeight')),
            '--label-4': JSON.stringify(t('colStatus')),
            '--label-5': JSON.stringify(t('colActions'))
          }"
        >
          <caption id="hist-caption" class="visually-hidden">{{ t('historyTab') }}</caption>
          <thead>
            <tr>
              <th scope="col">{{ t('colTxid') }}</th>
              <th scope="col" class="text-right">{{ t('colAmount') }}</th>
              <th scope="col">{{ t('colHeight') }}</th>
              <th scope="col">{{ t('colStatus') }}</th>
              <th scope="col">{{ t('colActions') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in filteredHistory" :key="item.txid">
              <th scope="row" class="font-mono text-xs">
                <div class="flex items-center gap-2.5">
                  <span
                    class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border"
                    :class="
                      item.netSatoshis !== undefined && item.netSatoshis > 0n
                        ? 'border-emerald-500/25 bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
                        : item.netSatoshis !== undefined && item.netSatoshis < 0n
                          ? 'border-[var(--brand-coral)]/30 bg-[var(--brand-coral)]/12 text-[var(--accent-coral)]'
                          : 'border-[var(--brand-cobalt)]/30 bg-[var(--surface-elevated)] text-[var(--accent)]'
                    "
                  >
                    <ArrowDownLeft
                      v-if="item.netSatoshis !== undefined && item.netSatoshis > 0n"
                      class="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    <ArrowUpRight
                      v-else-if="item.netSatoshis !== undefined && item.netSatoshis < 0n"
                      class="h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    <ArrowLeftRight v-else class="h-3.5 w-3.5" aria-hidden="true" />
                  </span>

                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <a
                        v-if="explorerBase"
                        :href="`${explorerBase}/tx/${item.txid}`"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
                        :title="item.txid"
                      >
                        <span>{{ item.txid.slice(0, 12) }}…{{ item.txid.slice(-8) }}</span>
                        <ExternalLink class="h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                      <span v-else :title="item.txid">
                        {{ item.txid.slice(0, 12) }}…{{ item.txid.slice(-8) }}
                      </span>

                      <button
                        type="button"
                        class="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text-main)]"
                        :title="t('copyBtn')"
                        :aria-label="`${t('copyBtn')} ${item.txid}`"
                        @click="copyText(item.txid)"
                      >
                        <Check v-if="copiedKey === item.txid" class="h-3 w-3 text-[var(--status-ok)]" aria-hidden="true" />
                        <Copy v-else class="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                    <span v-if="item.txType" class="block text-[10px] font-normal text-[var(--text-muted)]">
                      {{ item.txType }}
                    </span>
                  </div>
                </div>
              </th>

              <td class="text-right font-mono font-bold tabular-nums">
                <template v-if="item.netSatoshis !== undefined">
                  <span
                    :class="
                      item.netSatoshis > 0n
                        ? 'text-[var(--status-ok)]'
                        : item.netSatoshis < 0n
                          ? 'text-[var(--accent-coral)]'
                          : 'text-[var(--text-main)]'
                    "
                  >
                    {{ item.netSatoshis > 0n ? '+' : '' }}{{ satoshisToKrista(item.netSatoshis) }} KRISTA
                  </span>
                </template>
                <span v-else class="font-normal text-[var(--text-muted)]">—</span>
              </td>

              <td class="font-mono text-xs tabular-nums">
                {{ item.height !== null && item.height !== undefined ? `#${item.height.toLocaleString()}` : 'Mempool' }}
              </td>

              <td>
                <span
                  class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  :class="
                    item.confirmations > 0
                      ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
                      : 'bg-[var(--status-warn-bg)] text-[var(--status-warn)]'
                  "
                >
                  <CheckCircle2 v-if="item.confirmations > 0" class="h-3 w-3 shrink-0" aria-hidden="true" />
                  <Radio v-else class="h-3 w-3 shrink-0 animate-pulse" aria-hidden="true" />
                  <span>
                    {{ item.confirmations > 0 ? t('confirmedLabel', { n: item.confirmations }) : t('unconfirmedLabel') }}
                  </span>
                </span>
              </td>

              <td>
                <template v-if="store.spvMap.value[item.txid]">
                  <span
                    class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold"
                    :class="
                      store.spvMap.value[item.txid]?.verified
                        ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
                        : 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
                    "
                  >
                    <ShieldCheck
                      v-if="store.spvMap.value[item.txid]?.verified"
                      class="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <AlertTriangle v-else class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {{
                        store.spvMap.value[item.txid]?.verified
                          ? `${t('spvVerified')} (#${store.spvMap.value[item.txid]?.pos})`
                          : t('spvFailed')
                      }}
                    </span>
                  </span>
                </template>
                <button
                  v-else-if="item.confirmations > 0"
                  type="button"
                  :disabled="verifyingTxid === item.txid"
                  class="btn-ghost px-2.5 py-1 text-xs disabled:opacity-50"
                  @click="handleVerifySpv(item.txid)"
                >
                  <Shield class="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                  <span>{{ verifyingTxid === item.txid ? '...' : t('verifySpvBtn') }}</span>
                </button>
                <span v-else class="font-mono text-xs text-[var(--text-muted)]">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- UTXOs / Coin Control Panel -->
      <div
        v-else
        role="tabpanel"
        aria-labelledby="activity-tab-utxos"
        tabindex="0"
        class="table-wrapper"
      >
        <p v-if="filteredUtxos.length === 0" class="p-8 text-center text-sm text-[var(--text-muted)]">
          {{ t('noUtxosYet') }}
        </p>

        <table
          v-else
          class="wallet-table"
          :style="{
            '--label-2': JSON.stringify(t('colAmount')),
            '--label-3': JSON.stringify(t('colType')),
            '--label-4': JSON.stringify(t('colHeight')),
            '--label-5': JSON.stringify(t('colStatus'))
          }"
        >
          <caption id="utxo-caption" class="visually-hidden">{{ t('utxosTab') }}</caption>
          <thead>
            <tr>
              <th scope="col">{{ t('colTxid') }}</th>
              <th scope="col" class="text-right">{{ t('colAmount') }}</th>
              <th scope="col">{{ t('colType') }}</th>
              <th scope="col">{{ t('colHeight') }}</th>
              <th scope="col">{{ t('colStatus') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="u in filteredUtxos" :key="`${u.txid}:${u.vout}`">
              <th scope="row" class="font-mono text-xs">
                <div class="flex items-center gap-1.5">
                  <span :title="`${u.txid}:${u.vout}`">
                    {{ u.txid.slice(0, 10) }}…{{ u.txid.slice(-6) }}:{{ u.vout }}
                  </span>
                  <button
                    type="button"
                    class="rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--text-main)]"
                    :title="t('copyBtn')"
                    :aria-label="`${t('copyBtn')} ${u.txid}:${u.vout}`"
                    @click="copyText(`${u.txid}:${u.vout}`)"
                  >
                    <Check
                      v-if="copiedKey === `${u.txid}:${u.vout}`"
                      class="h-3 w-3 text-[var(--status-ok)]"
                      aria-hidden="true"
                    />
                    <Copy v-else class="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
                <span v-if="u.address" class="block text-[10px] font-normal text-[var(--text-muted)]">
                  {{ u.address }}
                </span>
              </th>

              <td class="text-right font-mono font-bold tabular-nums">
                {{ satoshisToKrista(u.satoshis) }}
                <span class="font-normal text-[var(--text-muted)]">KRISTA</span>
              </td>

              <td class="text-xs text-[var(--text-secondary)]">
                {{ getSimpleScriptLabel(u.scriptType, locale) }}
              </td>

              <td class="font-mono text-xs tabular-nums">
                {{ u.blockHeight !== null && u.blockHeight !== undefined ? `#${u.blockHeight.toLocaleString()}` : 'Mempool' }}
              </td>

              <td>
                <span
                  class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  :class="
                    utxoStatusInfo(u).kind === 'ok'
                      ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
                      : utxoStatusInfo(u).kind === 'cobalt'
                        ? 'bg-[var(--surface-elevated)] text-[var(--accent)]'
                        : 'bg-[var(--status-warn-bg)] text-[var(--status-warn)]'
                  "
                >
                  <CheckCircle2 v-if="utxoStatusInfo(u).kind === 'ok'" class="h-3 w-3 shrink-0" aria-hidden="true" />
                  <Clock v-else-if="utxoStatusInfo(u).kind === 'cobalt'" class="h-3 w-3 shrink-0" aria-hidden="true" />
                  <Lock v-else class="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{{ utxoStatusInfo(u).label }}</span>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>
