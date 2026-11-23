import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  HDWallet,
  SATOSHIS_PER_KRISTA,
  SIGHASH_NONE,
  bip38Encrypt,
  buildCltvTimelockScript,
  buildP2pkhScript,
  createPsbt,
  derivePubkeyHash,
  encodePsbtBase64,
  encodeWif,
  formatPaymentUri,
  getTxid,
  kristaToSatoshis,
  serializeTransaction,
  type Utxo
} from '@kristatech/sdk';
import {
  GLOSSARY_LANGUAGES,
  UI_TRANSLATIONS,
  sanitizeGlossaryLanguage,
  translateUi,
  type UiKey
} from '../app/utils/uiI18n.ts';
import {
  UnlockedWalletSession,
  createHdWalletProfile,
  createWatchOnlyProfile,
  deriveWatchOnlyAddressList,
  inspectPsbtBase64,
  prepareAndSignSend,
  restoreFromMnemonicProfile,
  restoreFromWifOrBip38Profile,
  revealWalletMnemonic,
  sanitizeEndpointsConfig,
  unlockWalletProfile
} from '../app/utils/walletCore.ts';

const TEST_MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

describe('KRISTA Lite Wallet Core & 17-Language UI', () => {
  it('creates, unlocks, derives addresses, and wipes HD wallet vaults cleanly', async () => {
    const { profile, session, mnemonic } = await createHdWalletProfile({
      label: 'My Test Vault',
      password: 'StrongPassword123!',
      network: 'mainnet',
      wordCount: 12
    });

    assert.equal(profile.mode, 'hd');
    assert.equal(profile.network, 'mainnet');
    assert.equal(mnemonic.split(' ').length, 12);
    assert.ok(profile.publicAddresses.p2pkh[0]!.startsWith('K'));
    assert.ok(profile.publicAddresses.taproot[0]!.startsWith('kt1p'));

    const p0 = session.deriveP2pkh(0);
    const t0 = session.deriveTaproot(0)!;
    assert.equal(p0.address, profile.publicAddresses.p2pkh[0]);
    assert.equal(t0.address, profile.publicAddresses.taproot[0]);

    // Wrong password must fail
    await assert.rejects(() => unlockWalletProfile(profile, 'WrongPassword999'));

    // Wipe clears keys and blocks further derivation
    session.wipe();
    assert.throws(() => session.deriveP2pkh(0), /locked and wiped/);

    // Unlocking encrypted vault restores identical keys
    const unlocked = await unlockWalletProfile(profile, 'StrongPassword123!');
    assert.equal(unlocked.deriveP2pkh(0).address, profile.publicAddresses.p2pkh[0]);
    assert.equal(unlocked.deriveTaproot(0)!.address, profile.publicAddresses.taproot[0]);
    unlocked.wipe();
  });

  it('restores mnemonic, WIF, and BIP38 6P encrypted cold keys', async () => {
    const hd = HDWallet.fromMnemonic(TEST_MNEMONIC, 'mainnet');
    const expectedP2pkh = hd.deriveP2pkh(0).address;

    const restoredHd = await restoreFromMnemonicProfile({
      mnemonic: TEST_MNEMONIC,
      password: 'VaultPassword!1',
      network: 'mainnet'
    });
    assert.equal(restoredHd.profile.publicAddresses.p2pkh[0], expectedP2pkh);
    restoredHd.session.wipe();

    // Restore from WIF and BIP38 6P key
    const k = hd.deriveP2pkh(0);
    const wif = encodeWif(k.privateKey, 'mainnet', true);
    const bip38 = bip38Encrypt(k.privateKey, 'paper-secret', 'mainnet', true);

    const restoredWif = await restoreFromWifOrBip38Profile({
      keyInput: wif,
      password: 'VaultPassword!2',
      network: 'mainnet'
    });
    assert.equal(restoredWif.profile.mode, 'wif');
    assert.equal(restoredWif.profile.publicAddresses.p2pkh[0], expectedP2pkh);
    restoredWif.session.wipe();

    const restoredBip38 = await restoreFromWifOrBip38Profile({
      keyInput: bip38,
      bip38Passphrase: 'paper-secret',
      password: 'VaultPassword!3',
      network: 'mainnet'
    });
    assert.equal(restoredBip38.profile.publicAddresses.p2pkh[0], expectedP2pkh);
    restoredBip38.session.wipe();
  });

  it('supports watch-only xpub and address lists while refusing unlock', async () => {
    const hd = HDWallet.fromMnemonic(TEST_MNEMONIC, 'mainnet');
    const xpub = hd.getAccountXpub(0, 44);
    const profXpub = createWatchOnlyProfile({ input: xpub, network: 'mainnet' });
    assert.equal(profXpub.mode, 'watch_only');

    const derived = deriveWatchOnlyAddressList(profXpub, 3);
    assert.equal(derived.length, 3);
    assert.equal(derived[0], hd.deriveP2pkh(0).address);
    assert.equal(derived[2], hd.deriveP2pkh(2).address);

    await assert.rejects(() => unlockWalletProfile(profXpub, 'anything'));

    const p0 = hd.deriveP2pkh(0).address;
    const t0 = hd.deriveTaproot(0).address;
    const profAddrs = createWatchOnlyProfile({ input: `${p0}, ${t0}`, network: 'mainnet' });
    assert.deepEqual(profAddrs.publicAddresses.p2pkh, [p0]);
    assert.deepEqual(profAddrs.publicAddresses.taproot, [t0]);
  });

  it('parses kristatech: URIs, protects locked UTXOs, builds PoL CLTV outputs & flags OP_RETURN 1000x fee', () => {
    const session = new UnlockedWalletSession({
      profileId: 'test',
      network: 'mainnet',
      payload: { kind: 'hd', mnemonic: TEST_MNEMONIC, passphrase: '' }
    });
    try {
      const sender = session.deriveP2pkh(0);
      const receiver = session.deriveP2pkh(1);
      const pkhSender = derivePubkeyHash(sender.privateKey);
      const cltvScript = buildCltvTimelockScript(9000, pkhSender);

      const utxos: Utxo[] = [
        {
          txid: '11'.repeat(32),
          vout: 0,
          satoshis: 100n * SATOSHIS_PER_KRISTA,
          scriptPubKey: buildP2pkhScript(pkhSender),
          scriptType: 'pubkeyhash',
          address: sender.address,
          confirmations: 20
        },
        {
          txid: '22'.repeat(32),
          vout: 0,
          satoshis: 250n * SATOSHIS_PER_KRISTA,
          scriptPubKey: cltvScript,
          scriptType: 'cltv_timelock',
          lockHeight: 9000,
          address: sender.address,
          confirmations: 500
        }
      ];

      // Payment URI send + PoL lock output + OP_RETURN warning
      const uri = formatPaymentUri({ address: receiver.address, amount: '12.5', label: 'Node' });
      const res = prepareAndSignSend({
        network: 'mainnet',
        session,
        utxos,
        recipientInput: uri,
        changeAddress: sender.address,
        currentHeight: 5000,
        opReturnMemo: 'KRISTA-LITE',
        lockHeight: 6500,
        receiveCount: 1,
        taprootCount: 1
      });

      assert.equal(res.destinationAddress, receiver.address);
      assert.equal(res.opReturn1000xWarning, true);
      assert.equal(res.polLockHeight, 6500);
      assert.equal(res.signed.tx.inputs.length, 1);
      assert.equal(res.signed.tx.inputs[0]!.txid, '11'.repeat(32)); // locked UTXO skipped

      // Attempting to spend ONLY the locked UTXO must fail locally
      assert.throws(
        () =>
          prepareAndSignSend({
            network: 'mainnet',
            session,
            utxos: [utxos[1]!],
            recipientInput: receiver.address,
            amountStr: '10',
            changeAddress: sender.address,
            currentHeight: 5000,
            receiveCount: 1,
            taprootCount: 1
          }),
        /No spendable UTXOs/
      );
    } finally {
      session.wipe();
    }
  });

  it('provides frozen 17-language UI dictionary parity and safe locale sanitization', () => {
    assert.equal(GLOSSARY_LANGUAGES.length, 17);
    assert.equal(Object.isFrozen(UI_TRANSLATIONS), true);
    const enKeys = Object.keys(UI_TRANSLATIONS.en).sort() as UiKey[];
    assert.ok(enKeys.length >= 60);

    for (const lang of GLOSSARY_LANGUAGES) {
      const dict = UI_TRANSLATIONS[lang.code];
      assert.equal(Object.isFrozen(dict), true);
      assert.deepEqual(Object.keys(dict).sort(), enKeys);
      for (const k of enKeys) {
        assert.ok(dict[k].trim().length > 0, `Empty UI key ${lang.code}.${k}`);
      }
    }

    assert.equal(translateUi('tr', 'tipHeight', { height: 5000 }), 'Blok #5000');
    assert.equal(translateUi('ja', 'navSend'), '送金');
    assert.equal(sanitizeGlossaryLanguage('__proto__', 'en'), 'en');
    assert.equal(sanitizeGlossaryLanguage('constructor', 'tr'), 'tr');
  });

  it('keeps mnemonic off unlocked session, validates endpoints, inspects PSBT addresses/fees, and verifies generated HTML CSP hashes', async () => {
    const { profile, session, mnemonic } = await createHdWalletProfile({
      password: 'StrongLightPassword#1',
      network: 'mainnet',
      wordCount: 12
    });
    assert.equal('mnemonic' in session, false);
    session.wipe();

    const revealed = await revealWalletMnemonic(profile, 'StrongLightPassword#1');
    assert.equal(revealed, mnemonic);

    assert.throws(
      () =>
        sanitizeEndpointsConfig('mainnet', {
          electrumUrls: ['ws://insecure.example.com'],
          explorerBrowserUrl: 'https://explorer.kristalteknoloji.com'
        }),
      /Insecure Electrum URL/i
    );
    assert.throws(
      () =>
        sanitizeEndpointsConfig('mainnet', {
          electrumUrls: ['wss://electrum.kristalteknoloji.com'],
          explorerBrowserUrl: 'javascript:alert(1)'
        }),
      /Invalid explorer browser URL/i
    );

    const hd = HDWallet.fromMnemonic(TEST_MNEMONIC, 'mainnet');
    const k0 = hd.deriveP2pkh(0);
    const k1 = hd.deriveP2pkh(1);
    const prevRaw = serializeTransaction({
      version: 1,
      inputs: [{ txid: 'aa'.repeat(32), vout: 0, scriptSig: new Uint8Array(0), sequence: 0xffffffff }],
      outputs: [{ satoshis: kristaToSatoshis('10'), scriptPubKey: k0.scriptPubKey }],
      locktime: 0
    });
    const prevTxid = getTxid(prevRaw);
    const psbt = createPsbt(
      {
        version: 1,
        inputs: [{ txid: prevTxid, vout: 0, scriptSig: new Uint8Array(0), sequence: 0xffffffff }],
        outputs: [
          { satoshis: kristaToSatoshis('4'), scriptPubKey: k1.scriptPubKey },
          { satoshis: kristaToSatoshis('5.9'), scriptPubKey: k0.scriptPubKey }
        ],
        locktime: 0
      },
      [{ nonWitnessUtxo: prevRaw, sighashType: SIGHASH_NONE }]
    );
    const inspected = inspectPsbtBase64(encodePsbtBase64(psbt), 'mainnet', [k0.address]);
    assert.equal(inspected.hasNonAllSighash, true);
    assert.equal(inspected.outputs[0]!.address, k1.address);
    assert.equal(inspected.outputs[0]!.isOwnChange, false);
    assert.equal(inspected.outputs[1]!.isOwnChange, true);
    assert.equal(inspected.feeSatoshis, kristaToSatoshis('0.1'));
    hd.wipe();

    const indexHtmlPath = path.resolve(import.meta.dirname, '..', '.output/public/index.html');
    if (fs.existsSync(indexHtmlPath)) {
      const html = fs.readFileSync(indexHtmlPath, 'utf8');
      const cspMatch = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
      assert.ok(cspMatch, 'Generated index.html must contain Content-Security-Policy meta tag');
      const csp = cspMatch[1]!;
      assert.ok(!csp.includes("'unsafe-inline'") || !csp.split("style-src")[0]!.includes("'unsafe-inline'"), 'script-src must not allow unsafe-inline');
      for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        const attrs = m[1] ?? '';
        const body = m[2] ?? '';
        if (/\bsrc\s*=/.test(attrs) || /\btype\s*=\s*["']application\/json["']/i.test(attrs) || !body) continue;
        const hashToken = `'sha256-${crypto.createHash('sha256').update(body, 'utf8').digest('base64')}'`;
        assert.ok(csp.includes(hashToken), `Inline script missing SHA-256 hash in CSP: ${hashToken}`);
      }
    }
  });
});
