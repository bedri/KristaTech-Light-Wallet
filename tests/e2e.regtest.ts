import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { kristaToSatoshis } from '@kristatech/sdk';
import { ElectrumServer, loadConfigFromEnv } from '@kristatech/electrum-server';
import {
  buildUnsignedPsbtForWallet,
  createHdWalletProfile,
  createWalletTransport,
  createWatchOnlyProfile,
  inspectPsbtBase64,
  prepareAndSignSend,
  signAndFinalizePsbtWithSession,
  syncWalletState,
  verifyTransactionSpv,
  type UnlockedWalletSession,
  type WalletTransportBundle
} from '../app/utils/walletCore.ts';

const KRISTATECHD_BIN =
  process.env.KRISTATECHD_BIN ?? '/home/bedri/Coin-Projects/KristaTech-KRISTA/src/kristatechd';
const RPC_USER = 'litee2e';
const RPC_PASS = 'litee2epass';

function allocatePort(host = '127.0.0.1'): Promise<{ port: number; server: net.Server }> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, host, () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind ephemeral port'));
        return;
      }
      resolve({ port: addr.port, server: srv });
    });
  });
}

async function allocateTwoFreePorts(): Promise<[number, number]> {
  const a = await allocatePort();
  const b = await allocatePort();
  await Promise.all([
    new Promise<void>((res) => a.server.close(() => res())),
    new Promise<void>((res) => b.server.close(() => res()))
  ]);
  return [a.port, b.port];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function rpcCall<T = unknown>(
  rpcPort: number,
  method: string,
  params: unknown[] = []
): Promise<T> {
  const auth = Buffer.from(`${RPC_USER}:${RPC_PASS}`, 'utf8').toString('base64');
  const res = await fetch(`http://127.0.0.1:${rpcPort}/`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ jsonrpc: '1.0', id: method, method, params })
  });
  const body = (await res.json()) as {
    result?: T;
    error?: { code: number; message: string } | null;
  };
  if (body.error) {
    throw new Error(`RPC ${method} (${body.error.code}): ${body.error.message}`);
  }
  return body.result as T;
}

describe('KRISTA Lite Wallet End-to-End Regtest (walletCore <-> ElectrumServer <-> kristatechd)', () => {
  let tmpDir = '';
  let rpcPort = 0;
  let daemon: ChildProcess | null = null;
  let electrum: ElectrumServer | null = null;
  let bundle: WalletTransportBundle | null = null;
  let wsPort = 0;

  const rpc = <T = unknown>(method: string, params: unknown[] = []): Promise<T> =>
    rpcCall<T>(rpcPort, method, params);

  const cleanupSync = () => {
    if (daemon && daemon.exitCode === null) {
      try {
        daemon.kill('SIGKILL');
      } catch {}
    }
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  };

  before(async () => {
    assert.ok(fs.existsSync(KRISTATECHD_BIN), `Missing daemon at ${KRISTATECHD_BIN}`);
    const [p2pPort, allocRpc] = await allocateTwoFreePorts();
    rpcPort = allocRpc;
    tmpDir = fs.mkdtempSync(path.join('/tmp', 'krista-lite-e2e-'));
    const nodeDir = path.join(tmpDir, 'node');
    fs.mkdirSync(nodeDir, { recursive: true });
    fs.writeFileSync(path.join(nodeDir, 'kristatech.conf'), '', 'utf8');

    process.on('exit', cleanupSync);

    daemon = spawn(
      KRISTATECHD_BIN,
      [
        '-regtest',
        `-datadir=${nodeDir}`,
        '-server=1',
        '-listen=0',
        '-txindex=1',
        `-port=${p2pPort}`,
        `-rpcport=${rpcPort}`,
        '-rpcbind=127.0.0.1',
        '-rpcallowip=127.0.0.1',
        `-rpcuser=${RPC_USER}`,
        `-rpcpassword=${RPC_PASS}`,
        '-fallbackfee=0.0001',
        '-printtoconsole=0'
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );

    const deadline = Date.now() + 30_000;
    let ready = false;
    while (Date.now() < deadline) {
      try {
        const info = await rpc<{ chain: string }>('getblockchaininfo');
        if (info.chain === 'regtest') {
          ready = true;
          break;
        }
      } catch {}
      await sleep(200);
    }
    assert.ok(ready, 'Timed out waiting for regtest kristatechd');

    await rpc('generate', [110]);

    const config = loadConfigFromEnv({
      KRISTA_NETWORK: 'regtest',
      KRISTA_RPC_URL: `http://127.0.0.1:${rpcPort}/`,
      KRISTA_RPC_USER: RPC_USER,
      KRISTA_RPC_PASS: RPC_PASS,
      ELECTRUM_DB_PATH: path.join(tmpDir, 'electrum.sqlite'),
      ELECTRUM_TCP_PORT: '0',
      ELECTRUM_WS_PORT: '0',
      ELECTRUM_POLL_MS: '500'
    });
    electrum = new ElectrumServer(config);
    const addrs = await electrum.start({ initialSync: true, startPoll: false });
    wsPort = addrs.wsPort!;

    bundle = createWalletTransport('regtest', {
      electrumUrls: [`ws://127.0.0.1:${wsPort}`],
      explorerBrowserUrl: ''
    });
  });

  after(async () => {
    process.removeListener('exit', cleanupSync);
    if (bundle) {
      await bundle.close();
      bundle = null;
    }
    if (electrum) {
      await electrum.close();
      electrum = null;
    }
    if (daemon && daemon.exitCode === null) {
      try {
        await rpc('stop');
      } catch {}
      const deadline = Date.now() + 10_000;
      while (daemon.exitCode === null && Date.now() < deadline) {
        await sleep(100);
      }
      if (daemon.exitCode === null) daemon.kill('SIGKILL');
    }
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('executes full KRISTA Lite lifecycle: create HD vault -> P2PKH + SPV proof -> PoL lock protection & unlock -> Taproot -> Watch-Only PSBT', async () => {
    let session: UnlockedWalletSession | null = null;
    try {
      const created = await createHdWalletProfile({
        label: 'Lite E2E',
        password: 'RegtestVaultPassword!',
        network: 'regtest',
        wordCount: 12
      });
      session = created.session;
      const addr0 = session.deriveP2pkh(0).address;
      const addr1 = session.deriveP2pkh(1).address;
      const tap0 = session.deriveTaproot(0)!.address;

      // 1) Initial empty sync
      const emptySnap = await syncWalletState(bundle!.transport, [addr0, addr1, tap0], 'regtest');
      assert.equal(emptySnap.spendableSatoshis, 0n);

      // 2) Fund P2PKH -> sync -> send tx -> confirm -> verify SPV Merkle proof
      await rpc('sendtoaddress', [addr0, 50]);
      await rpc('generate', [1]);
      await electrum!.syncOnce();

      const snap1 = await syncWalletState(bundle!.transport, [addr0, addr1, tap0], 'regtest');
      assert.equal(snap1.spendableSatoshis, kristaToSatoshis('50'));

      const sendRes = prepareAndSignSend({
        network: 'regtest',
        session,
        utxos: snap1.utxos,
        recipientInput: addr1,
        amountStr: '15',
        changeAddress: addr0,
        currentHeight: snap1.tip.height,
        receiveCount: 2,
        taprootCount: 1
      });
      const txid1 = await bundle!.transport.broadcastTransaction(sendRes.signed.hex);
      await rpc('generate', [1]);
      await electrum!.syncOnce();

      const spv1 = await verifyTransactionSpv(bundle!, txid1);
      assert.equal(spv1.verified, true);
      assert.ok(spv1.blockHeight >= 112);

      // 3) Send PoL CLTV locked output back to addr0 -> verify protected -> unlock after blocks -> spend
      const snap2 = await syncWalletState(bundle!.transport, [addr0, addr1, tap0], 'regtest');
      const lockHeight = snap2.tip.height + 4;
      const polRes = prepareAndSignSend({
        network: 'regtest',
        session,
        utxos: snap2.utxos,
        recipientInput: addr0,
        amountStr: '20',
        changeAddress: addr1,
        currentHeight: snap2.tip.height,
        lockHeight,
        receiveCount: 2,
        taprootCount: 1
      });
      await bundle!.transport.broadcastTransaction(polRes.signed.hex);
      await rpc('generate', [1]);
      await electrum!.syncOnce();

      const snapLocked = await syncWalletState(bundle!.transport, [addr0], 'regtest');
      assert.equal(snapLocked.lockedSatoshis, kristaToSatoshis('20'));

      const needBlocks = lockHeight - snapLocked.tip.height + 1;
      await rpc('generate', [needBlocks]);
      await electrum!.syncOnce();

      const snapUnlocked = await syncWalletState(bundle!.transport, [addr0], 'regtest');
      assert.equal(snapUnlocked.lockedSatoshis, 0n);
      assert.equal(snapUnlocked.spendableSatoshis, kristaToSatoshis('20'));

      const spendPol = prepareAndSignSend({
        network: 'regtest',
        session,
        utxos: snapUnlocked.utxos,
        recipientInput: addr1,
        amountStr: '5',
        changeAddress: addr0,
        currentHeight: snapUnlocked.tip.height,
        receiveCount: 2,
        taprootCount: 1
      });
      await bundle!.transport.broadcastTransaction(spendPol.signed.hex);
      await rpc('generate', [1]);
      await electrum!.syncOnce();

      // 4) Fund Taproot ktrt1p... & spend via SDK + Electrum
      await rpc('sendtoaddress', [tap0, 30]);
      await rpc('generate', [1]);
      await electrum!.syncOnce();

      const snapTap = await syncWalletState(bundle!.transport, [tap0], 'regtest');
      assert.equal(snapTap.spendableSatoshis, kristaToSatoshis('30'));
      const spendTap = prepareAndSignSend({
        network: 'regtest',
        session,
        utxos: snapTap.utxos,
        recipientInput: addr0,
        amountStr: '10',
        changeAddress: tap0,
        currentHeight: snapTap.tip.height,
        receiveCount: 2,
        taprootCount: 1
      });
      await bundle!.transport.broadcastTransaction(spendTap.signed.hex);
      await rpc('generate', [1]);
      await electrum!.syncOnce();

      // 5) Watch-only unsigned PSBT build + cold sign/finalize + broadcast
      const xpub = session.getAccountXpub()!;
      const watchProf = createWatchOnlyProfile({ input: xpub, network: 'regtest' });
      const snapWatch = await syncWalletState(bundle!.transport, [addr0], 'regtest');
      const unsignedPsbt = buildUnsignedPsbtForWallet({
        network: 'regtest',
        utxos: snapWatch.utxos,
        recipientInput: addr1,
        amountStr: '3',
        changeAddress: addr0,
        currentHeight: snapWatch.tip.height
      });
      const summary = inspectPsbtBase64(unsignedPsbt.psbtBase64);
      assert.equal(summary.hasAllInputsReady, false);

      const signedPsbt = signAndFinalizePsbtWithSession(
        unsignedPsbt.psbtBase64,
        session,
        watchProf.receiveCount + 1,
        1
      );
      assert.equal(signedPsbt.finalized, true);
      assert.ok(signedPsbt.rawHex && signedPsbt.txid);

      const psbtBroadcastTxid = await bundle!.transport.broadcastTransaction(signedPsbt.rawHex);
      assert.equal(psbtBroadcastTxid, signedPsbt.txid);
      await rpc('generate', [1]);
      await electrum!.syncOnce();

      const spvPsbt = await verifyTransactionSpv(bundle!, psbtBroadcastTxid);
      assert.equal(spvPsbt.verified, true);
    } finally {
      session?.wipe();
    }
  });
});
