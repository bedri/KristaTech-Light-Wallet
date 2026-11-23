<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { getCategoryLabel, getLocalizedGlossaryTerm, type GlossaryTermId } from '@kristatech/sdk';
import { BookOpen, HelpCircle, X } from 'lucide-vue-next';
import { useWalletI18n } from '~/composables/useWalletI18n';
import { attachDialogLightDismiss } from '~/utils/formAriaSync';

const props = defineProps<{
  termId: GlossaryTermId;
  label?: string;
}>();

const { locale, t } = useWalletI18n();
const dialogRef = ref<HTMLDialogElement | null>(null);
const titleId = `term-title-${props.termId}-${Math.random().toString(36).slice(2, 7)}`;
let detachDismiss: (() => void) | null = null;

const term = computed(() => getLocalizedGlossaryTerm(props.termId, locale.value));
const categoryLabel = computed(() =>
  term.value ? getCategoryLabel(term.value.category, locale.value) : ''
);

const openModal = () => {
  dialogRef.value?.showModal();
};

const closeModal = () => {
  dialogRef.value?.close('close');
};

const onDialogClose = () => {
  if (dialogRef.value) dialogRef.value.returnValue = '';
};

onMounted(() => {
  if (dialogRef.value) {
    detachDismiss = attachDialogLightDismiss(dialogRef.value);
  }
});

onBeforeUnmount(() => {
  detachDismiss?.();
});
</script>

<template>
  <span class="inline-flex items-center">
    <button
      type="button"
      class="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--accent)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--brand-cobalt)]/15"
      :aria-label="label || term?.plainTitle || termId"
      @click="openModal"
    >
      <HelpCircle class="h-3.5 w-3.5" aria-hidden="true" />
    </button>

    <dialog
      ref="dialogRef"
      closedby="any"
      :aria-labelledby="titleId"
      @close="onDialogClose"
    >
      <div v-if="term" class="space-y-4">
        <div class="flex items-start justify-between gap-3 border-b border-[var(--border-card)] pb-3">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center gap-1 rounded-full bg-[var(--surface-elevated)] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                <BookOpen class="h-3 w-3" aria-hidden="true" />
                {{ categoryLabel }}
              </span>
              <span class="rounded border border-[var(--brand-coral)]/30 bg-[var(--brand-coral)]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-coral)]">
                {{ term.technicalTerm }}
              </span>
            </div>
            <h2 :id="titleId" class="mt-2 text-lg font-extrabold tracking-tight text-[var(--text-main)]">
              {{ term.plainTitle }}
            </h2>
          </div>

          <button
            type="button"
            class="btn-ghost shrink-0 px-2.5 py-1.5 text-xs"
            autofocus
            @click="closeModal"
          >
            <X class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{{ t('closeBtn') }}</span>
          </button>
        </div>

        <p class="text-sm font-semibold leading-relaxed text-[var(--text-main)]">
          {{ term.oneLiner }}
        </p>

        <p class="text-sm leading-relaxed text-[var(--text-secondary)]">
          {{ term.detail }}
        </p>

        <div class="rounded-xl border border-[var(--border-card)] bg-[var(--surface-elevated)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          <span class="mr-1.5 font-mono font-bold text-[var(--accent)]">KRISTA:</span>
          <span>{{ term.example }}</span>
        </div>
      </div>
    </dialog>
  </span>
</template>
