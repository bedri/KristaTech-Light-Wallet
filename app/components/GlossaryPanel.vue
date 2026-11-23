<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  GLOSSARY_CATEGORY_LABELS,
  getCategoryLabel,
  searchGlossary,
  type GlossaryCategory
} from '@kristatech/sdk';
import { BookOpen, Globe, Search } from 'lucide-vue-next';
import { useWalletI18n } from '~/composables/useWalletI18n';

const { locale, languages, setLocale, t } = useWalletI18n();
const query = ref('');
const selectedCategory = ref<GlossaryCategory | 'all'>('all');

const categories = Object.keys(GLOSSARY_CATEGORY_LABELS) as GlossaryCategory[];

const filteredEntries = computed(() => {
  const searched = searchGlossary(query.value, locale.value);
  const byCat =
    selectedCategory.value === 'all'
      ? searched
      : searched.filter((e) => e.category === selectedCategory.value);

  return byCat.map((e) => ({
    id: e.id,
    technicalTerm: e.technicalTerm,
    category: e.category,
    categoryLabel: getCategoryLabel(e.category, locale.value),
    qtFaqTopic: e.qtFaqTopic,
    loc: e.translations[locale.value]
  }));
});
</script>

<template>
  <section class="card-surface p-5 sm:p-6">
    <!-- Header -->
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-card)] pb-4">
      <div class="flex items-center gap-3">
        <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--brand-cobalt)]/30 bg-[var(--surface-elevated)] text-[var(--accent)]">
          <BookOpen class="h-5 w-5" aria-hidden="true" />
        </div>
        <div class="flex items-center gap-2">
          <h2 class="text-lg font-extrabold tracking-tight">{{ t('navGlossary') }}</h2>
          <span class="rounded-full border border-[var(--border-card)] bg-[var(--surface-elevated)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--accent)]">
            17
          </span>
        </div>
      </div>

      <label class="relative flex items-center">
        <Globe class="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
        <select
          :value="locale"
          aria-label="Glossary Language"
          class="wallet-input !w-auto !py-1.5 !pl-8 !pr-3 font-mono text-xs"
          @change="setLocale(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="l in languages" :key="l.code" :value="l.code">
            {{ l.nativeName }} ({{ l.code.toUpperCase() }})
          </option>
        </select>
      </label>
    </div>

    <!-- Search & Single-Row Category Tabs -->
    <div class="mt-4 space-y-3">
      <div class="relative flex items-center">
        <Search class="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
        <input
          v-model="query"
          type="search"
          :placeholder="t('glossarySearchPlaceholder')"
          class="wallet-input !pl-9"
        />
      </div>

      <div
        role="tablist"
        aria-label="Glossary categories"
        class="tab-strip border-b border-[var(--border-card)]"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="selectedCategory === 'all'"
          @click="selectedCategory = 'all'"
        >
          <span>{{ t('allCategories') }}</span>
        </button>

        <button
          v-for="cat in categories"
          :key="cat"
          type="button"
          role="tab"
          :aria-selected="selectedCategory === cat"
          @click="selectedCategory = cat"
        >
          <span>{{ getCategoryLabel(cat, locale) }}</span>
        </button>
      </div>
    </div>

    <!-- Glossary Cards Grid -->
    <div class="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
      <article v-for="item in filteredEntries" :key="item.id" class="card-subtle p-4">
        <div class="flex items-start justify-between gap-2">
          <span class="rounded-md bg-[var(--surface-elevated)] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
            {{ item.categoryLabel }}
          </span>
          <span class="font-mono text-[11px] text-[var(--text-muted)]">
            {{ t('faqTopicLabel', { n: item.qtFaqTopic }) }}
          </span>
        </div>

        <h3 class="mt-2.5 text-base font-extrabold tracking-tight text-[var(--text-main)]">
          {{ item.loc.plainTitle }}
        </h3>
        <p class="font-mono text-xs font-semibold text-[var(--accent-coral)]">
          {{ item.technicalTerm }}
        </p>

        <p class="mt-2 text-sm leading-relaxed text-[var(--text-main)]">
          {{ item.loc.oneLiner }}
        </p>
        <p class="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
          {{ item.loc.detail }}
        </p>

        <p class="mt-3 rounded-lg border border-[var(--border-card)] bg-[var(--surface-elevated)] p-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          {{ item.loc.example }}
        </p>
      </article>
    </div>
  </section>
</template>
