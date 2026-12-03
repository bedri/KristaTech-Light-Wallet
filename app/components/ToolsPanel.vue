<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { bip38Decrypt, bip38Encrypt, satoshisToKrista, signMessage, verifyMessage } from '@kristatech/sdk';
import {
  ArrowUpRight,
  CheckCircle2,
  FileCode2,
  Key,
  PenLine,
  Search,
  ShieldCheck
} from 'lucide-vue-next';
import { useWalletI18n } from '~/composables/useWalletI18n';
import { useWalletStore } from '~/composables/useWalletStore';
import {
  buildUnsignedPsbtForWallet,
  inspectPsbtBase64,
  signAndFinalizePsbtWithSession,
  type PsbtInspectionSummary
} from '~/utils/walletCore';

const { t } = useWalletI18n();
const store = useWalletStore();

// PSBT Workbench
const psbtRecipient = ref('');
const psbtAmount = ref('');
const psbtBase64 = ref('');
const psbtSummary = ref<PsbtInspectionSummary | null>(null);
const psbtFinalHex = ref('');
const psbtFinalTxid = ref('');
const psbtMsg = ref('');
const psbtErr = ref('');

const buildUnsigned = () => {
  psbtErr.value = '';
  psbtMsg.value = '';
  const prof = store.activeProfile.value;
  const snap = store.snapshot.value;
  if (!prof || !snap) return;
  try {
    const changeAddr = store.activeAddresses.value.p2pkh[0] ?? store.activeAddresses.value.all[0];
    if (!changeAddr) throw new Error('No change address');
    const res = buildUnsignedPsbtForWallet({
      network: prof.network,
      utxos: snap.utxos,
      recipientInput: psbtRecipient.value,
      amountStr: psbtAmount.value,
      feeRatePerKb: snap.fees.standardSatPerKb,
      changeAddress: changeAddr,
      currentHeight: snap.tip.height
    });
    psbtBase64.value = res.psbtBase64;
    psbtSummary.value = inspectPsbtBase64(res.psbtBase64, prof.network, store.activeAddresses.value.all);
    psbtFinalHex.value = '';
  } catch (err) {
    psbtErr.value = err instanceof Error ? err.message : String(err);
  }
};

const inspectPsbt = () => {
  psbtErr.value = '';
  const net = store.activeProfile.value?.network ?? 'mainnet';
  try {
    psbtSummary.value = inspectPsbtBase64(psbtBase64.value, net, store.activeAddresses.value.all);
  } catch (err) {
    psbtErr.value = err instanceof Error ? err.message : String(err);
  }
};

const signFinalizePsbt = () => {
  psbtErr.value = '';
  psbtMsg.value = '';
  const prof = store.activeProfile.value;
  const sess = store.session.value;
  if (!prof || !sess) {
    psbtErr.value = 'Unlock a wallet with private keys to sign PSBTs';
    return;
  }
  try {
    const res = signAndFinalizePsbtWithSession(
      psbtBase64.value,
      sess,
      prof.receiveCount,
      prof.taprootCount
    );
    psbtBase64.value = res.psbtBase64;
    psbtSummary.value = inspectPsbtBase64(res.psbtBase64, prof.network, store.activeAddresses.value.all);
    if (res.finalized && res.rawHex && res.txid) {
      psbtFinalHex.value = res.rawHex;
      psbtFinalTxid.value = res.txid;
      psbtMsg.value = `Finalized TX: ${res.txid}`;
    } else {
      psbtMsg.value = `Signed ${res.signedCount} input(s) (waiting for remaining co-signers)`;
    }
  } catch (err) {
    psbtErr.value = err instanceof Error ? err.message : String(err);
  }
};

const broadcastFinalPsbt = async () => {
  if (!psbtFinalHex.value) return;
  psbtErr.value = '';
  try {
    const txid = await store.broadcastRawTx(psbtFinalHex.value);
    psbtMsg.value = t('txBroadcastSuccess', { txid });
    psbtFinalHex.value = '';
  } catch (err) {
    psbtErr.value = err instanceof Error ? err.message : String(err);
  }
};

// Message Sign & Verify
const msgText = ref('');
const msgSig = ref('');
const verifyAddr = ref('');
const verifyResult = ref<string>('');

const handleSignMsg = () => {
  verifyResult.value = '';
  const prof = store.activeProfile.value;
  const sess = store.session.value;
  if (!prof || !sess) {
    verifyResult.value = 'Unlock wallet first to sign';
    return;
  }
  const key = sess.deriveP2pkh(0);
  msgSig.value = signMessage(msgText.value, key.privateKey, true, prof.network);
  verifyAddr.value = key.address;
  verifyResult.value = `Signed by ${key.address}`;
};

const handleVerifyMsg = () => {
  const net = store.activeProfile.value?.network ?? 'mainnet';
  try {
    const ok = verifyMessage(msgText.value, msgSig.value.trim(), verifyAddr.value.trim(), net);
    verifyResult.value = ok ? 'Signature VALID' : 'Signature INVALID';
  } catch (err) {
    verifyResult.value = err instanceof Error ? err.message : String(err);
  }
};

// BIP38 Cold Key Utility
const bip38Pass = ref('');
const bip38KeyText = ref('');
const bip38Result = ref('');

const handleBip38Encrypt = () => {
  const prof = store.activeProfile.value;
  const sess = store.session.value;
  if (!prof || !sess || !bip38Pass.value) {
    bip38Result.value = 'Unlock wallet and enter BIP38 passphrase';
    return;
  }
  const key = sess.deriveP2pkh(0);
  bip38KeyText.value = bip38Encrypt(key.privateKey, bip38Pass.value, prof.network, true);
  bip38Result.value = `Encrypted 6P key for ${key.address}`;
};

const handleBip38Decrypt = () => {
  const net = store.activeProfile.value?.network ?? 'mainnet';
  try {
    const dec = bip38Decrypt(bip38KeyText.value.trim(), bip38Pass.value, net);
    bip38Result.value = `Decrypted OK -> Address: ${dec.address} (compressed=${dec.compressed})`;
  } catch (err) {
    bip38Result.value = err instanceof Error ? err.message : String(err);
  }
};

onBeforeUnmount(() => {
  bip38Pass.value = '';
  bip38KeyText.value = '';
});
</script>

<template>
  <div class="space-y-5">
    <!-- 1. PSBT Workbench -->
    <section class="card-surface p-5 sm:p-6">
      <div class="flex items-center gap-3 border-b border-[var(--border-card)] pb-4">
        <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--brand-cobalt)]/30 bg-[var(--surface-elevated)] text-[var(--accent)]">
          <FileCode2 class="h-5 w-5" aria-hidden="true" />
        </div>
        <div class="flex items-center gap-2">
          <h2 class="text-lg font-extrabold tracking-tight">{{ t('psbtTitle') }}</h2>
          <TermBadge term-id="psbt" />
        </div>
      </div>

      <div class="card-subtle mt-4 p-4">
        <p class="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
          {{ t('psbtBuildTitle') }}
        </p>
        <div class="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_140px_auto]">
          <input
            v-model="psbtRecipient"
            type="text"
            placeholder="KT... / kt1q... / kt1p..."
            class="wallet-input font-mono text-xs"
          />
          <input
            v-model="psbtAmount"
            type="text"
            inputmode="decimal"
            placeholder="0.00"
            class="wallet-input font-mono text-xs"
          />
          <button
            type="button"
            class="btn-cobalt px-4 py-2 text-xs"
            @click="buildUnsigned"
          >
            PSBT
          </button>
        </div>
      </div>

      <div class="mt-4 space-y-3">
        <label for="psbt-b64" class="block text-xs font-semibold text-[var(--text-muted)]">
          {{ t('psbtBase64Label') }}
        </label>
        <textarea id="psbt-b64" v-model="psbtBase64" rows="3" class="wallet-input font-mono text-xs" />

        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            class="btn-ghost px-3.5 py-2 text-xs"
            @click="inspectPsbt"
          >
            <Search class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{{ t('psbtInspectBtn') }}</span>
          </button>

          <button
            v-if="!store.isWatchOnly.value"
            type="button"
            class="btn-cobalt px-3.5 py-2 text-xs"
            @click="signFinalizePsbt"
          >
            <ShieldCheck class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{{ t('psbtSignFinalizeBtn') }}</span>
          </button>

          <button
            v-if="psbtFinalHex"
            type="button"
            class="btn-coral px-3.5 py-2 text-xs"
            @click="broadcastFinalPsbt"
          >
            <ArrowUpRight class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{{ t('psbtBroadcastBtn') }}</span>
          </button>
        </div>

        <div v-if="psbtSummary" class="card-subtle space-y-2 p-3.5 text-xs">
          <div class="flex flex-wrap gap-3 font-mono font-semibold text-[var(--text-main)]">
            <span>Inputs: {{ psbtSummary.inputsCount }}</span>
            <span>•</span>
            <span>Signed: {{ psbtSummary.signedInputsCount }}</span>
            <span>•</span>
            <span>Finalized: {{ psbtSummary.finalizedInputsCount }}</span>
            <template v-if="psbtSummary.feeSatoshis !== null">
              <span>•</span>
              <span>Fee: {{ satoshisToKrista(psbtSummary.feeSatoshis) }} KRISTA</span>
            </template>
          </div>
          <p v-if="psbtSummary.hasNonAllSighash" class="font-semibold text-[var(--status-danger)]">
            Non-ALL sighash detected — signing blocked for safety.
          </p>
          <p v-if="psbtSummary.absurdFeeWarning" class="font-semibold text-[var(--status-danger)]">
            Warning: Abnormally high PSBT fee detected.
          </p>
          <p v-if="psbtSummary.unverifiedLegacyInputsCount > 0" class="font-semibold text-[var(--status-warn)]">
            {{ psbtSummary.unverifiedLegacyInputsCount }} legacy input(s) lack full nonWitnessUtxo verification.
          </p>
          <ul class="space-y-1.5 font-mono text-[var(--text-muted)]">
            <li
              v-for="(out, idx) in psbtSummary.outputs"
              :key="idx"
              class="rounded border border-[var(--border-card)] bg-[var(--surface-card)] px-2.5 py-1.5"
            >
              <div class="flex items-center justify-between gap-2 text-[var(--text-main)]">
                <span class="font-bold">{{ out.amountKrista }} KRISTA</span>
                <span>{{ out.isOwnChange ? 'CHANGE · ' : '' }}{{ out.scriptType }}</span>
              </div>
              <div v-if="out.address" class="mt-0.5 break-all text-[11px]">
                → {{ out.address }}
              </div>
            </li>
          </ul>
        </div>

        <p
          v-if="psbtMsg"
          class="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-[var(--status-ok-bg)] p-3 text-xs font-medium text-[var(--status-ok)]"
        >
          <CheckCircle2 class="h-4 w-4 shrink-0" aria-hidden="true" />
          <span class="break-all">{{ psbtMsg }}</span>
        </p>

        <p
          v-if="psbtErr"
          role="alert"
          class="rounded-xl border border-rose-500/30 bg-[var(--status-danger-bg)] p-3 text-xs font-medium text-[var(--status-danger)]"
        >
          {{ psbtErr }}
        </p>
      </div>
    </section>

    <!-- 2. Message Signing & Verification -->
    <section class="card-surface p-5 sm:p-6">
      <div class="flex items-center gap-3 border-b border-[var(--border-card)] pb-4">
        <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--brand-cobalt)]/30 bg-[var(--surface-elevated)] text-[var(--accent)]">
          <PenLine class="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 class="text-lg font-extrabold tracking-tight">{{ t('msgSignTitle') }}</h2>
      </div>

      <div class="mt-4 space-y-3">
        <div>
          <label for="msg-text" class="block text-xs font-semibold text-[var(--text-muted)]">
            {{ t('msgTextLabel') }}
          </label>
          <textarea id="msg-text" v-model="msgText" rows="2" class="wallet-input mt-1 text-xs" />
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label for="msg-addr" class="block text-xs font-semibold text-[var(--text-muted)]">
              {{ t('msgAddrLabel') }}
            </label>
            <input id="msg-addr" v-model="verifyAddr" type="text" class="wallet-input mt-1 font-mono text-xs" />
          </div>
          <div>
            <label for="msg-sig" class="block text-xs font-semibold text-[var(--text-muted)]">
              {{ t('msgSigLabel') }}
            </label>
            <input id="msg-sig" v-model="msgSig" type="text" class="wallet-input mt-1 font-mono text-xs" />
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          <button
            v-if="!store.isWatchOnly.value"
            type="button"
            class="btn-cobalt px-4 py-2 text-xs"
            @click="handleSignMsg"
          >
            <PenLine class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{{ t('signBtn') }}</span>
          </button>
          <button
            type="button"
            class="btn-ghost px-4 py-2 text-xs"
            @click="handleVerifyMsg"
          >
            <ShieldCheck class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{{ t('verifyBtn') }}</span>
          </button>
        </div>

        <p v-if="verifyResult" class="card-subtle p-3 font-mono text-xs font-semibold text-[var(--text-main)]">
          {{ verifyResult }}
        </p>
      </div>
    </section>

    <!-- 3. BIP38 Cold Paper-Key Utility -->
    <section class="card-surface p-5 sm:p-6">
      <div class="flex items-center gap-3 border-b border-[var(--border-card)] pb-4">
        <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--brand-coral)]/30 bg-[var(--brand-coral)]/10 text-[var(--accent-coral)]">
          <Key class="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 class="text-lg font-extrabold tracking-tight">{{ t('bip38Title') }}</h2>
      </div>

      <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <input
          v-model="bip38Pass"
          type="password"
          :placeholder="t('bip38PassLabel')"
          class="wallet-input text-xs"
        />
        <input
          v-model="bip38KeyText"
          type="text"
          placeholder="6P..."
          class="wallet-input font-mono text-xs"
        />
      </div>

      <div class="mt-3 flex flex-wrap gap-2">
        <button
          v-if="!store.isWatchOnly.value"
          type="button"
          class="btn-cobalt px-4 py-2 text-xs"
          @click="handleBip38Encrypt"
        >
          {{ t('bip38EncryptBtn') }}
        </button>
        <button
          type="button"
          class="btn-ghost px-4 py-2 text-xs"
          @click="handleBip38Decrypt"
        >
          {{ t('bip38DecryptBtn') }}
        </button>
      </div>

      <p v-if="bip38Result" class="card-subtle mt-3 p-3 font-mono text-xs break-all">
        {{ bip38Result }}
      </p>
    </section>
  </div>
</template>
