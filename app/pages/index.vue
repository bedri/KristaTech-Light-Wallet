<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, type Component } from 'vue';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Eye,
  Globe,
  LayoutGrid,
  Lock,
  Monitor,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  Wrench
} from 'lucide-vue-next';
import { useTheme } from '~/composables/useTheme';
import { useWalletI18n } from '~/composables/useWalletI18n';
import { useWalletStore, type WalletTab } from '~/composables/useWalletStore';

const { locale, languages, setLocale, t } = useWalletI18n();
const { preference: themePref, systemDark, resolvedTheme, setPreference } = useTheme();
const store = useWalletStore();

interface NavItem {
  id: WalletTab;
  label: string;
  icon: Component;
  badge?: string;
}

const navTabs = computed<NavItem[]>(() => {
  const list: NavItem[] = [
    { id: 'overview', label: t('navOverview'), icon: LayoutGrid }
  ];
  if (!store.isWatchOnly.value) {
    list.push({ id: 'send', label: t('navSend'), icon: ArrowUpRight });
  }
  list.push(
    { id: 'receive', label: t('navReceive'), icon: ArrowDownLeft },
    { id: 'activity', label: t('navActivity'), icon: Activity },
    { id: 'tools', label: t('navTools'), icon: Wrench },
    { id: 'glossary', label: t('navGlossary'), icon: BookOpen, badge: '17' },
    { id: 'settings', label: t('navSettings'), icon: Settings }
  );
  return list;
});

const activeNavItem = computed(
  () => navTabs.value.find((item) => item.id === store.activeTab.value) ?? navTabs.value[0]!
);

const toggleTheme = () => {
  const target: 'light' | 'dark' = resolvedTheme.value === 'dark' ? 'light' : 'dark';
  const osScheme: 'light' | 'dark' = systemDark.value ? 'dark' : 'light';
  setPreference(target === osScheme ? 'system' : target);
};

const themeActionTitle = computed(() => {
  const modeNote =
    themePref.value === 'system'
      ? `${t('themeSystem')} (${resolvedTheme.value === 'dark' ? t('themeDark') : t('themeLight')})`
      : resolvedTheme.value === 'dark'
        ? t('themeDark')
        : t('themeLight');
  return `${t('appearanceLabel')}: ${modeNote}`;
});

const primaryElectrumHost = computed(() => {
  const raw = store.snapshot.value?.tip.server || store.activeProfile.value?.endpoints.electrumUrls[0] || '';
  if (!raw) return '—';
  try {
    return new URL(raw).host || raw;
  } catch {
    return raw.replace(/^wss?:\/\//, '');
  }
});

const profileModeSummary = computed(() => {
  const prof = store.activeProfile.value;
  if (!prof) return '';
  if (prof.mode === 'watch_only') return t('watchOnlyBadge');
  if (prof.mode === 'wif') return 'WIF Cold Key';
  const coinType = prof.network === 'mainnet' ? 7676 : 1;
  return `HD · m/44'/${coinType}'/0'`;
});

const networkPillClass = computed(() => {
  const net = store.activeProfile.value?.network;
  if (net === 'mainnet') {
    return 'bg-emerald-500/10 text-[var(--status-ok)] border-emerald-500/25';
  }
  if (net === 'testnet') {
    return 'bg-amber-500/10 text-[var(--status-warn)] border-amber-500/25';
  }
  return 'bg-[var(--brand-cobalt)]/15 text-[var(--accent)] border-[var(--brand-cobalt)]/30';
});

const onActivity = () => {
  if (store.isUnlocked.value && !store.isWatchOnly.value) {
    store.resetAutoLockTimer();
  }
};

onMounted(() => {
  if (typeof window === 'undefined') return;
  window.addEventListener('pointerdown', onActivity, { passive: true });
  window.addEventListener('keydown', onActivity, { passive: true });
  if (store.isUnlocked.value) {
    void store.refreshState();
  }
});

onBeforeUnmount(() => {
  if (typeof window === 'undefined') return;
  window.removeEventListener('pointerdown', onActivity);
  window.removeEventListener('keydown', onActivity);
});
</script>

<template>
  <div class="min-h-dvh">
    <!-- Onboarding / Locked Vault Shell -->
    <div v-if="!store.activeProfile.value || !store.isUnlocked.value" class="flex min-h-dvh flex-col">
      <header class="topbar-glass sticky top-0 z-30 flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
        <div class="flex items-center gap-2.5">
          <div class="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-card)] bg-[var(--surface-card)]">
            <img src="/logo.svg" alt="KristaTech Logo" class="h-5 w-5" />
          </div>
          <div class="flex flex-col">
            <span class="text-sm font-extrabold tracking-tight leading-none">{{ t('appName') }}</span>
            <span class="mt-0.5 font-mono text-[10px] tracking-wider text-[var(--text-muted)]">
              NON-CUSTODIAL SPV
            </span>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            class="btn-ghost relative h-8 w-8 !p-0"
            :title="themeActionTitle"
            :aria-label="themeActionTitle"
            @click="toggleTheme"
          >
            <Sun v-if="resolvedTheme === 'dark'" class="h-4 w-4 text-[var(--brand-coral)]" aria-hidden="true" />
            <Moon v-else class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <Monitor
              v-if="themePref === 'system'"
              class="absolute -right-1 -bottom-1 h-3 w-3 rounded-full bg-[var(--surface-card)] p-0.5 text-[var(--text-muted)]"
              aria-hidden="true"
            />
          </button>

          <label for="light-onboard-locale" class="relative flex items-center">
            <Globe class="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            <select
              id="light-onboard-locale"
              name="locale"
              :value="locale"
              aria-label="Language"
              class="wallet-input !w-auto !py-1 !pl-8 !pr-3 font-mono text-xs"
              @change="setLocale(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="l in languages" :key="l.code" :value="l.code">
                {{ l.code.toUpperCase() }} · {{ l.nativeName }}
              </option>
            </select>
          </label>
        </div>
      </header>

      <main class="flex flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <WalletOnboarding v-if="!store.activeProfile.value" />
        <UnlockScreen v-else />
      </main>
    </div>

    <!-- Institutional Desktop App Shell (Unlocked) -->
    <div v-else class="min-h-dvh">
      <!-- Fixed Desktop Left Rail Sidebar (lg+) -->
      <aside class="sidebar-shell hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:w-[248px] lg:flex-col lg:justify-between">
        <div class="flex flex-col gap-5 p-4">
          <!-- Brand Header + Network Pill -->
          <div class="flex items-center justify-between gap-2 px-1">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-card)] bg-[var(--surface-elevated)]">
                <img src="/logo.svg" alt="KristaTech Logo" class="h-5 w-5" />
              </div>
              <div class="min-w-0">
                <div class="truncate text-sm font-extrabold tracking-tight leading-none">
                  {{ t('appName') }}
                </div>
                <div class="mt-0.5 font-mono text-[9px] uppercase tracking-wider text-[var(--text-muted)]">
                  NON-CUSTODIAL
                </div>
              </div>
            </div>

            <span
              class="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider"
              :class="networkPillClass"
            >
              <span
                class="h-1.5 w-1.5 rounded-full"
                :class="store.activeProfile.value.network === 'mainnet' ? 'bg-emerald-400' : store.activeProfile.value.network === 'testnet' ? 'bg-amber-400' : 'bg-[var(--brand-cobalt)]'"
              />
              {{ store.activeProfile.value.network }}
            </span>
          </div>

          <!-- Active Vault Profile Card -->
          <div class="card-subtle p-3">
            <div class="flex items-center justify-between gap-2">
              <span class="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {{ profileModeSummary }}
              </span>
              <ShieldCheck
                v-if="!store.isWatchOnly.value"
                class="h-3.5 w-3.5 shrink-0 text-[var(--status-ok)]"
                aria-hidden="true"
              />
              <Eye
                v-else
                class="h-3.5 w-3.5 shrink-0 text-[var(--status-warn)]"
                aria-hidden="true"
              />
            </div>
            <div class="mt-1.5 flex items-center justify-between gap-2">
              <span class="truncate text-xs font-bold text-[var(--text-main)]">
                {{ store.activeProfile.value.label }}
              </span>
              <span class="shrink-0 rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                {{ store.activeAddresses.value.all.length }}
              </span>
            </div>
          </div>

          <!-- Primary Vertical Navigation -->
          <nav aria-label="Wallet sections" class="flex flex-col gap-1">
            <button
              v-for="item in navTabs"
              :key="item.id"
              type="button"
              class="nav-rail-item"
              :aria-current="store.activeTab.value === item.id ? 'page' : undefined"
              @click="store.activeTab.value = item.id"
            >
              <span class="flex items-center gap-3 min-w-0">
                <component
                  :is="item.icon"
                  class="h-4 w-4 shrink-0"
                  :class="store.activeTab.value === item.id ? 'text-[var(--accent)]' : ''"
                  aria-hidden="true"
                />
                <span class="truncate">{{ item.label }}</span>
              </span>
              <span
                v-if="item.badge"
                class="rounded border border-[var(--border-card)] bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]"
              >
                {{ item.badge }}
              </span>
            </button>
          </nav>
        </div>

        <!-- Bottom Pinned Electrum SPV Node & Lock Control -->
        <div class="flex flex-col gap-2.5 border-t border-[var(--border-card)] p-3.5">
          <div class="card-subtle p-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <span
                  class="h-2 w-2 rounded-full"
                  :class="
                    store.syncing.value
                      ? 'animate-pulse bg-amber-400'
                      : store.connected.value
                        ? 'bg-emerald-500'
                        : 'bg-rose-500'
                  "
                />
                <span class="font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                  Electrum SPV
                </span>
              </div>
              <span class="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                {{ store.snapshot.value ? `#${store.snapshot.value.tip.height.toLocaleString()}` : '—' }}
              </span>
            </div>
            <p
              class="mt-1 truncate font-mono text-[10px] text-[var(--text-muted)]"
              :title="store.activeProfile.value.endpoints.electrumUrls[0]"
            >
              {{ primaryElectrumHost }}
            </p>
          </div>

          <button
            v-if="!store.isWatchOnly.value"
            type="button"
            class="btn-ghost w-full px-3 py-2 text-xs hover:!border-[var(--status-danger)] hover:!text-[var(--status-danger)]"
            @click="store.lockWallet()"
          >
            <Lock class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{{ t('lockWallet') }}</span>
          </button>
        </div>
      </aside>

      <!-- Main Column -->
      <div class="flex min-h-dvh flex-col pb-24 lg:pb-8 lg:pl-[248px]">
        <!-- Sticky Top Context Header -->
        <header class="topbar-glass sticky top-0 z-30 flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
          <div class="flex min-w-0 items-center gap-2.5">
            <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border-card)] bg-[var(--surface-card)] lg:hidden">
              <img src="/logo.svg" alt="KristaTech Logo" class="h-4 w-4" />
            </div>

            <div class="flex min-w-0 items-center gap-2">
              <h1 class="truncate text-sm font-bold tracking-tight sm:text-base">
                {{ activeNavItem.label }}
              </h1>
              <span class="hidden font-mono text-xs text-[var(--text-muted)] sm:inline">/</span>
              <span class="hidden truncate font-mono text-xs text-[var(--text-muted)] sm:inline">
                {{ store.activeProfile.value.label }}
              </span>
              <span
                class="inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase lg:hidden"
                :class="networkPillClass"
              >
                {{ store.activeProfile.value.network }}
              </span>
              <span
                v-if="store.isWatchOnly.value"
                class="hidden rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--status-warn)] sm:inline-flex"
              >
                {{ t('watchOnlyBadge') }}
              </span>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <!-- Clickable Sync Status Pill -->
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs font-semibold transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)]"
              :title="t('refreshNow')"
              @click="store.refreshState()"
            >
              <span
                class="h-2 w-2 shrink-0 rounded-full"
                :class="
                  store.syncing.value
                    ? 'animate-pulse bg-amber-400'
                    : store.connected.value
                      ? 'bg-emerald-500'
                      : 'bg-rose-500'
                "
              />
              <RefreshCw
                class="h-3.5 w-3.5 text-[var(--text-muted)]"
                :class="store.syncing.value ? 'motion-safe:animate-spin' : ''"
                aria-hidden="true"
              />
              <span class="hidden font-mono text-[11px] sm:inline">
                {{
                  store.syncing.value
                    ? t('syncingLabel')
                    : store.snapshot.value
                      ? `${t('syncedLabel')} · ${t('tipHeight', { height: store.snapshot.value.tip.height })}`
                      : t('offlineLabel')
                }}
              </span>
              <span class="font-mono text-[11px] sm:hidden">
                {{
                  store.syncing.value
                    ? '...'
                    : store.snapshot.value
                      ? `#${store.snapshot.value.tip.height}`
                      : t('offlineLabel')
                }}
              </span>
            </button>

            <!-- Quick Theme Toggle -->
            <button
              type="button"
              class="btn-ghost relative h-8 w-8 !p-0"
              :title="themeActionTitle"
              :aria-label="themeActionTitle"
              @click="toggleTheme"
            >
              <Sun v-if="resolvedTheme === 'dark'" class="h-4 w-4 text-[var(--brand-coral)]" aria-hidden="true" />
              <Moon v-else class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <Monitor
                v-if="themePref === 'system'"
                class="absolute -right-1 -bottom-1 h-3 w-3 rounded-full bg-[var(--surface-card)] p-0.5 text-[var(--text-muted)]"
                aria-hidden="true"
              />
            </button>

            <!-- Compact 17-Language Selector -->
            <label for="light-header-locale" class="relative flex items-center">
              <Globe class="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              <select
                id="light-header-locale"
                name="headerLocale"
                :value="locale"
                aria-label="Language"
                class="wallet-input !w-auto !py-1 !pl-8 !pr-2.5 font-mono text-xs"
                @change="setLocale(($event.target as HTMLSelectElement).value)"
              >
                <option v-for="l in languages" :key="l.code" :value="l.code">
                  {{ l.code.toUpperCase() }} · {{ l.nativeName }}
                </option>
              </select>
            </label>

            <!-- Mobile Quick Lock -->
            <button
              v-if="!store.isWatchOnly.value"
              type="button"
              class="btn-ghost h-8 w-8 !p-0 lg:hidden"
              :title="t('lockWallet')"
              :aria-label="t('lockWallet')"
              @click="store.lockWallet()"
            >
              <Lock class="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        <!-- Active Route Content -->
        <main class="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-5 sm:px-6">
          <div
            v-if="store.lastError.value"
            role="alert"
            class="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-[var(--status-danger-bg)] px-4 py-3 text-xs font-medium text-[var(--status-danger)]"
          >
            <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{{ store.lastError.value }}</span>
          </div>

          <template v-if="store.activeTab.value === 'overview'">
            <BalanceHero />
            <ActivityPanel />
          </template>
          <SendPanel v-else-if="store.activeTab.value === 'send'" />
          <ReceivePanel v-else-if="store.activeTab.value === 'receive'" />
          <ActivityPanel v-else-if="store.activeTab.value === 'activity'" />
          <ToolsPanel v-else-if="store.activeTab.value === 'tools'" />
          <GlossaryPanel v-else-if="store.activeTab.value === 'glossary'" />
          <SettingsPanel v-else-if="store.activeTab.value === 'settings'" />
        </main>
      </div>

      <!-- Mobile/Tablet Single-Row Scrollable Bottom Navigation (<lg) -->
      <nav
        aria-label="Mobile wallet navigation"
        class="mobile-nav-rail fixed inset-x-0 bottom-0 z-30 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <button
          v-for="item in navTabs"
          :key="`m-${item.id}`"
          type="button"
          class="mobile-nav-item"
          :aria-current="store.activeTab.value === item.id ? 'page' : undefined"
          @click="store.activeTab.value = item.id"
        >
          <component :is="item.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{{ item.label }}</span>
        </button>
      </nav>
    </div>

    <!-- Non-intrusive Status Toast -->
    <div
      v-if="store.toast.value"
      role="status"
      aria-live="polite"
      class="fixed right-4 bottom-20 z-40 flex max-w-sm items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-xl lg:bottom-6"
      :class="
        store.toast.value.kind === 'err'
          ? 'border-rose-500/40 bg-[var(--surface-card)] text-[var(--status-danger)]'
          : store.toast.value.kind === 'warn'
            ? 'border-amber-500/40 bg-[var(--surface-card)] text-[var(--status-warn)]'
            : 'border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--text-main)]'
      "
    >
      <AlertCircle v-if="store.toast.value.kind === 'err'" class="h-4 w-4 shrink-0" aria-hidden="true" />
      <AlertTriangle v-else-if="store.toast.value.kind === 'warn'" class="h-4 w-4 shrink-0" aria-hidden="true" />
      <CheckCircle2 v-else class="h-4 w-4 shrink-0 text-[var(--status-ok)]" aria-hidden="true" />
      <span class="break-words">{{ store.toast.value.text }}</span>
    </div>
  </div>
</template>
