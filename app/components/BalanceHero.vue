<script setup lang="ts">
import { computed, ref } from 'vue';
import { isUtxoSpendable, satoshisToKrista } from '@kristatech/sdk';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  Clock,
  Eye,
  EyeOff,
  Gauge,
  KeyRound,
  Lock,
  Radio,
  Server,
  ShieldCheck
} from 'lucide-vue-next';
import { useWalletI18n } from '~/composables/useWalletI18n';
import { useWalletStore } from '~/composables/useWalletStore';
import { splitKristaBalance } from '~/utils/formatBalance';

const { t } = useWalletI18n();
const store = useWalletStore();

const hideBalance = ref(false);
const snap = computed(() => store.snapshot.value);
const fmt = (sats?: bigint) => (sats !== undefined ? satoshisToKrista(sats) : '0.00000000');

const spendableParts = computed(() => splitKristaBalance(fmt(snap.value?.spendableSatoshis)));
const lockedParts = computed(() => splitKristaBalance(fmt(snap.value?.lockedSatoshis)));
const immatureParts = computed(() => splitKristaBalance(fmt(snap.value?.immatureSatoshis)));
const pendingParts = computed(() => splitKristaBalance(fmt(snap.value?.unconfirmedSatoshis)));

const hasLocked = computed(() => (snap.value?.lockedSatoshis ?? 0n) > 0n);
const hasImmature = computed(() => (snap.value?.immatureSatoshis ?? 0n) > 0n);
const hasPending = computed(() => (snap.value?.unconfirmedSatoshis ?? 0n) !== 0n);

const utxoCounts = computed(() => {
  const s = snap.value;
  const net = store.activeProfile.value?.network ?? 'mainnet';
  if (!s) return { locked: 0, immature: 0, mempool: 0 };
  let locked = 0;
  let immature = 0;
  let mempool = 0;
  for (const u of s.utxos) {
    if ((u.confirmations ?? 0) <= 0) {
      mempool++;
      continue;
    }
    const st = isUtxoSpendable(u, s.tip.height, net);
    if (!st.spendable) {
      if (st.reason === 'locked') locked++;
      else immature++;
    }
  }
  const mempoolTx = s.history.filter((h) => (h.confirmations ?? 0) <= 0).length;
  return { locked, immature, mempool: Math.max(mempool, mempoolTx) };
});

const pathBadge = computed(() => {
  const prof = store.activeProfile.value;
  if (!prof) return '';
  if (prof.mode === 'watch_only') return t('watchOnlyBadge');
  if (prof.mode === 'wif') return 'WIF · P2PKH';
  const coinType = prof.network === 'mainnet' ? 7676 : 1;
  return `m/44'/${coinType}'/0' · m/86'`;
});

const primaryHost = computed(() => {
  const raw = snap.value?.tip.server || store.activeProfile.value?.endpoints.electrumUrls[0] || '';
  if (!raw) return '—';
  try {
    return new URL(raw).host || raw;
  } catch {
    return raw.replace(/^wss?:\/\//, '');
  }
});

const endpointCount = computed(
  () => store.activeProfile.value?.endpoints.electrumUrls.filter(Boolean).length ?? 0
);

const standardFeeText = computed(() => {
  const perKb = snap.value?.fees.standardSatPerKb;
  if (perKb === undefined) return '—';
  const satPerVb = Number(perKb) / 1000;
  const rounded = satPerVb >= 10 ? satPerVb.toFixed(1) : satPerVb.toFixed(2).replace(/0$/, '');
  return `${rounded} sat/vB`;
});
</script>

<template>
  <section class="space-y-4" aria-label="Balance summary">
    <!-- Hero Balance Vault Card -->
    <div class="vault-hero p-5 sm:p-7">
      <div
        aria-hidden="true"
        class="vault-hero-glow-cobalt pointer-events-none absolute -top-24 -left-16 h-72 w-72 rounded-full blur-3xl"
      />
      <div
        aria-hidden="true"
        class="vault-hero-glow-coral pointer-events-none absolute -right-16 -bottom-24 h-64 w-64 rounded-full blur-3xl"
      />

      <!-- Top Hero Header Row -->
      <div class="relative z-10 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-card)] pb-5">
        <div class="flex flex-wrap items-center gap-2.5">
          <span class="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {{ t('spendableBalance') }}
          </span>
          <TermBadge term-id="utxo" />
          <button
            type="button"
            class="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-card)] bg-[var(--surface-subtle)] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-main)]"
            :aria-pressed="hideBalance"
            :aria-label="hideBalance ? 'Show balance' : 'Hide balance'"
            :title="hideBalance ? 'Show balance' : 'Hide balance'"
            @click="hideBalance = !hideBalance"
          >
            <EyeOff v-if="hideBalance" class="h-3.5 w-3.5" aria-hidden="true" />
            <Eye v-else class="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <span class="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-card)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--text-muted)]">
            <span class="h-1.5 w-1.5 rounded-full bg-[var(--brand-cobalt)]" />
            {{ pathBadge }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          <button
            v-if="!store.isWatchOnly.value"
            type="button"
            class="btn-coral px-4 py-2 text-xs sm:text-sm"
            @click="store.activeTab.value = 'send'"
          >
            <span>{{ t('quickSend') }}</span>
            <ArrowUpRight class="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            class="btn-cobalt px-4 py-2 text-xs sm:text-sm"
            @click="store.activeTab.value = 'receive'"
          >
            <ArrowDownLeft class="h-4 w-4" aria-hidden="true" />
            <span>{{ t('quickReceive') }}</span>
          </button>
        </div>
      </div>

      <!-- Central Split Balance Readout -->
      <div class="relative z-10 flex flex-col justify-between gap-4 py-6 md:flex-row md:items-end">
        <div>
          <div class="flex flex-wrap items-baseline gap-1 font-mono tracking-tight">
            <span class="text-4xl font-bold text-[var(--text-main)] tabular-nums sm:text-5xl">
              {{ hideBalance ? '••••••' : spendableParts.whole }}
            </span>
            <span
              v-if="hideBalance || spendableParts.fraction"
              class="text-2xl font-medium text-[var(--text-muted)] tabular-nums sm:text-3xl"
            >
              {{ hideBalance ? '.••••••••' : spendableParts.fraction }}
            </span>
            <span
              class="ml-2 inline-flex items-center rounded-md border border-[var(--brand-coral)]/35 bg-[var(--brand-coral)]/12 px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-[var(--accent-coral)] align-middle"
            >
              KRISTA
            </span>
          </div>

          <p class="mt-3 flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <ShieldCheck class="h-4 w-4 shrink-0 text-[var(--status-ok)]" aria-hidden="true" />
            <span>{{ t('protectedUtxoNote') }}</span>
          </p>
        </div>

        <div
          v-if="snap"
          class="flex flex-col items-start rounded-lg border border-[var(--border-card)] bg-[var(--surface-subtle)] px-3.5 py-2 md:items-end"
        >
          <span class="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {{ t('totalBalance') }}
          </span>
          <span class="mt-0.5 font-mono text-sm font-bold text-[var(--text-main)] tabular-nums">
            {{ hideBalance ? '••••••' : fmt(snap.confirmedSatoshis) }}
            <span class="text-xs font-medium text-[var(--text-muted)]">KRISTA</span>
          </span>
        </div>
      </div>

      <!-- 3 Tonal Metric Cards -->
      <div class="relative z-10 grid grid-cols-1 gap-3.5 pt-2 md:grid-cols-3">
        <!-- PoL Locked -->
        <div
          class="card-subtle p-4 transition-colors"
          :class="hasLocked ? '!border-[var(--status-warn)]/45' : ''"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <Lock class="h-4 w-4 text-[var(--status-warn)]" aria-hidden="true" />
              <span class="text-xs font-semibold text-[var(--text-secondary)]">
                {{ t('lockedBalance') }}
              </span>
              <TermBadge term-id="pol" />
            </div>
            <span class="rounded border border-amber-500/25 bg-[var(--status-warn-bg)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[var(--status-warn)]">
              PoL / CLTV
            </span>
          </div>
          <p class="mt-2 font-mono text-lg font-bold tracking-tight text-[var(--text-main)] tabular-nums">
            <template v-if="hideBalance">••••••</template>
            <template v-else>
              {{ lockedParts.whole }}<span class="text-sm font-medium text-[var(--text-muted)]">{{ lockedParts.fraction }}</span>
            </template>
            <span class="ml-1 text-xs font-normal text-[var(--text-muted)]">KRISTA</span>
          </p>
          <p class="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
            {{ utxoCounts.locked }} UTXO(s)
          </p>
        </div>

        <!-- Immature -->
        <div
          class="card-subtle p-4 transition-colors"
          :class="hasImmature ? '!border-[var(--accent)]/50' : ''"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <Clock class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span class="text-xs font-semibold text-[var(--text-secondary)]">
                {{ t('immatureBalance') }}
              </span>
              <TermBadge term-id="immature" />
            </div>
            <span class="rounded border border-[var(--brand-cobalt)]/25 bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[var(--accent)]">
              COINBASE
            </span>
          </div>
          <p class="mt-2 font-mono text-lg font-bold tracking-tight text-[var(--text-main)] tabular-nums">
            <template v-if="hideBalance">••••••</template>
            <template v-else>
              {{ immatureParts.whole }}<span class="text-sm font-medium text-[var(--text-muted)]">{{ immatureParts.fraction }}</span>
            </template>
            <span class="ml-1 text-xs font-normal text-[var(--text-muted)]">KRISTA</span>
          </p>
          <p class="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
            {{ utxoCounts.immature }} UTXO(s)
          </p>
        </div>

        <!-- Pending -->
        <div
          class="card-subtle p-4 transition-colors"
          :class="hasPending ? '!border-[var(--brand-coral)]/45' : ''"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <Radio
                class="h-4 w-4 text-[var(--accent-coral)]"
                :class="hasPending ? 'animate-pulse' : ''"
                aria-hidden="true"
              />
              <span class="text-xs font-semibold text-[var(--text-secondary)]">
                {{ t('pendingBalance') }}
              </span>
              <TermBadge term-id="spv" />
            </div>
            <span class="rounded border border-[var(--brand-coral)]/25 bg-[var(--brand-coral)]/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[var(--accent-coral)]">
              MEMPOOL
            </span>
          </div>
          <p class="mt-2 font-mono text-lg font-bold tracking-tight text-[var(--text-main)] tabular-nums">
            <template v-if="hideBalance">••••••</template>
            <template v-else>
              {{ pendingParts.whole }}<span class="text-sm font-medium text-[var(--text-muted)]">{{ pendingParts.fraction }}</span>
            </template>
            <span class="ml-1 text-xs font-normal text-[var(--text-muted)]">KRISTA</span>
          </p>
          <p class="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
            {{ utxoCounts.mempool }} pending
          </p>
        </div>
      </div>
    </div>

    <!-- 4-Card Real Network Telemetry Strip -->
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <!-- 1. SPV Electrum Node -->
      <div class="card-surface flex items-center gap-3 p-3.5">
        <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/25 bg-[var(--status-ok-bg)] text-[var(--status-ok)]">
          <Server class="h-4 w-4" aria-hidden="true" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            <span>SPV Electrum Node</span>
            <span
              class="h-1.5 w-1.5 rounded-full"
              :class="store.connected.value ? 'bg-emerald-500' : 'bg-rose-500'"
            />
          </div>
          <p class="truncate font-mono text-xs font-semibold text-[var(--text-main)]" :title="primaryHost">
            {{ primaryHost }}
          </p>
          <p class="font-mono text-[10px] text-[var(--text-muted)]">
            {{ store.connected.value ? t('syncedLabel') : t('offlineLabel') }} · {{ endpointCount }} endpoint(s)
          </p>
        </div>
      </div>

      <!-- 2. Current Block -->
      <div class="card-surface flex items-center gap-3 p-3.5">
        <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--brand-cobalt)]/25 bg-[var(--surface-elevated)] text-[var(--accent)]">
          <Boxes class="h-4 w-4" aria-hidden="true" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {{ t('colHeight') }}
          </div>
          <p class="font-mono text-xs font-semibold text-[var(--text-main)] tabular-nums">
            {{ snap ? `#${snap.tip.height.toLocaleString()}` : '—' }}
          </p>
          <p class="truncate font-mono text-[10px] text-[var(--text-muted)]" :title="snap?.tip.hash">
            {{ snap?.tip.hash ? `${snap.tip.hash.slice(0, 14)}…` : t('offlineLabel') }}
          </p>
        </div>
      </div>

      <!-- 3. Standard Fee -->
      <div class="card-surface flex items-center gap-3 p-3.5">
        <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-500/25 bg-[var(--status-warn-bg)] text-[var(--status-warn)]">
          <Gauge class="h-4 w-4" aria-hidden="true" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {{ t('feeStandard') }}
          </div>
          <p class="font-mono text-xs font-semibold text-[var(--text-main)] tabular-nums">
            {{ standardFeeText }}
          </p>
          <p class="truncate font-mono text-[10px] text-[var(--text-muted)]">
            {{
              snap
                ? `${snap.fees.standardSatPerKb.toLocaleString()} sat/KB · ${snap.fees.source}`
                : '—'
            }}
          </p>
        </div>
      </div>

      <!-- 4. Tracked Addresses -->
      <div class="card-surface flex items-center gap-3 p-3.5">
        <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--brand-coral)]/25 bg-[var(--brand-coral)]/10 text-[var(--accent-coral)]">
          <KeyRound class="h-4 w-4" aria-hidden="true" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Tracked Addresses
          </div>
          <p class="font-mono text-xs font-semibold text-[var(--text-main)] tabular-nums">
            {{ store.activeAddresses.value.all.length }}
          </p>
          <p class="truncate font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
            P2PKH: {{ store.activeAddresses.value.p2pkh.length }} · Taproot: {{ store.activeAddresses.value.taproot.length }}
          </p>
        </div>
      </div>
    </div>
  </section>
</template>
