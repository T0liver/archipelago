import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket as WsSocket } from 'ws';
import type { MilestoneCueKind } from '@archipelago/schema';
import { createFocusRelay, createMemoryStorage } from '../src/index.ts';
import { createRelayServer, type RelayServerHandle } from '../src/server.ts';

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 3000,
  intervalMs = 15
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  expect(predicate()).toBe(true);
}

describe('@archipelago/focus-relay — HTTP + WebSocket Live Room Relay', () => {
  const activeServers: RelayServerHandle[] = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (activeServers.length > 0) {
      const srv = activeServers.pop()!;
      await srv.close();
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('serves GET /api/health with CORS *, static assets, and SPA index.html fallback', async () => {
    const tmpStatic = fs.mkdtempSync(path.join(os.tmpdir(), 'archipelago-static-'));
    tempDirs.push(tmpStatic);
    fs.mkdirSync(path.join(tmpStatic, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(tmpStatic, 'index.html'), '<!doctype html><title>Archipelago</title>');
    fs.writeFileSync(path.join(tmpStatic, 'assets', 'bundle.js'), 'console.log("cozy");');

    const server = await createRelayServer({ port: 0, staticDir: tmpStatic });
    activeServers.push(server);
    expect(server.port).toBeGreaterThan(0);

    const healthRes = await fetch(`${server.httpUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('access-control-allow-origin')).toBe('*');
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      version: string;
      activeRooms: number;
      connectedPeers: number;
    };
    expect(healthJson).toEqual({
      ok: true,
      version: '0.1.0',
      activeRooms: 0,
      connectedPeers: 0,
    });

    const jsRes = await fetch(`${server.httpUrl}/assets/bundle.js`);
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers.get('content-type')).toContain('javascript');
    expect(await jsRes.text()).toContain('cozy');

    // SPA route falls back to index.html
    const spaRes = await fetch(`${server.httpUrl}/cove/COVE-4821`);
    expect(spaRes.status).toBe(200);
    expect(await spaRes.text()).toContain('<title>Archipelago</title>');
  });

  it('connects 2 live clients in a COVE-XXXX room, syncs islands, dispatches boats, syncs shared timer & cleans up', async () => {
    const server = await createRelayServer({ port: 0 });
    activeServers.push(server);

    const bobMilestones: { kind: MilestoneCueKind; message: string }[] = [];

    const clientA = createFocusRelay({
      storage: createMemoryStorage(),
      peerId: 'peer-alice',
      defaultDisplayName: 'Alice',
      bridgeStepIntervalMs: 15,
      webSocketFactory: (url) => new WsSocket(url),
    });

    const clientB = createFocusRelay({
      storage: createMemoryStorage(),
      peerId: 'peer-bob',
      defaultDisplayName: 'Bob',
      bridgeStepIntervalMs: 15,
      webSocketFactory: (url) => new WsSocket(url),
    });

    clientB.subscribe({
      onMilestone: (kind, message) => bobMilestones.push({ kind, message }),
    });

    try {
      clientA.setHomeBiome('sakura');
      clientB.setHomeBiome('fjord');
      clientB.setSimulatedNeighborCount(1);

      // 1. Alice creates a room -> receives COVE-XXXX code
      const roomCode = await clientA.createRoom('Alice', server.wsUrl);
      expect(roomCode).toMatch(/^COVE-\d{4}$/);
      expect(clientA.getSnapshot().room.connectionState).toBe('connected');
      expect(clientA.getSnapshot().room.peerCount).toBe(1);

      // 2. Bob joins Alice's room (case-insensitive normalization)
      await clientB.joinRoom(roomCode.toLowerCase(), 'Bob', server.wsUrl);

      await waitFor(
        () =>
          clientA.getSnapshot().room.peerCount === 2 &&
          clientB.getSnapshot().room.peerCount === 2
      );

      expect(server.getHealth()).toEqual({
        ok: true,
        version: '0.1.0',
        activeRooms: 1,
        connectedPeers: 2,
      });

      // Live peer takes priority on dockIndex 0 ahead of simulated neighbors
      const snapA = clientA.getSnapshot();
      expect(snapA.world.neighbors[0]?.peerId).toBe('peer-bob');
      expect(snapA.world.neighbors[0]?.isSimulated).toBe(false);
      expect(snapA.world.neighbors[0]?.dockIndex).toBe(0);
      expect(snapA.world.neighbors[1]?.isSimulated).toBe(true);
      expect(snapA.world.neighbors[1]?.dockIndex).toBe(1);

      const snapB = clientB.getSnapshot();
      expect(snapB.world.neighbors[0]?.peerId).toBe('peer-alice');
      expect(snapB.world.neighbors[0]?.island.seed.biome).toBe('sakura');
      expect(snapB.world.neighbors).toHaveLength(2); // 1 live (Alice) + 1 simulated (Mika)

      // Wait ~80ms for bridge buildProgress to ramp smoothly to 1.0 on both clients
      await waitFor(() =>
        clientA.getSnapshot().world.bridges.every((b) => b.buildProgress === 1) &&
        clientB.getSnapshot().world.bridges.every((b) => b.buildProgress === 1)
      );

      // 3. Alice completes a task -> sprouts landmark & syncs updated island presence to Bob
      const aliceInitialPropsOnBob =
        clientB.getSnapshot().world.neighbors.find((n) => n.peerId === 'peer-alice')?.island.props
          .length ?? 0;

      const task = clientA.addTask('Light harbor torii lantern');
      clientA.toggleTaskComplete(task.id);

      await waitFor(() => {
        const aliceOnBob = clientB
          .getSnapshot()
          .world.neighbors.find((n) => n.peerId === 'peer-alice');
        return (
          (aliceOnBob?.island.props.length ?? 0) > aliceInitialPropsOnBob &&
          Boolean(
            aliceOnBob?.island.props.some(
              (p) => p.provenance.label === 'Task: Light harbor torii lantern'
            )
          )
        );
      });

      // 4. Alice sends an explicit celebration boat -> Bob receives boat_dispatched + boat_arrival cue
      clientA.sendCelebrationBoat('Warm greetings from Sakura Cove!');

      await waitFor(() =>
        clientB
          .getSnapshot()
          .world.boats.some(
            (b) =>
              b.fromPeerId === 'peer-alice' &&
              b.toPeerId === 'home' &&
              b.kind === 'celebration_lantern' &&
              b.caption === 'Warm greetings from Sakura Cove!'
          )
      );
      expect(
        bobMilestones.some(
          (m) => m.kind === 'boat_arrival' && m.message === 'Warm greetings from Sakura Cove!'
        )
      ).toBe(true);

      // 5. Shared Pomodoro Timer Sync across the room
      clientA.setDurations(30, 5);
      clientA.startTimer();
      clientA.setSharedTimerEnabled(true);

      await waitFor(() => {
        const t = clientB.getSnapshot().timer;
        return (
          clientB.getSnapshot().room.sharedTimerEnabled === true &&
          t.phase === 'focus' &&
          t.isRunning === true &&
          t.totalPhaseSeconds === 1800
        );
      });

      clientA.pauseTimer();
      await waitFor(() => clientB.getSnapshot().timer.isRunning === false);

      // 6. Bob leaves the room -> Alice sees peerCount drop to 1 & simulated neighbors remain intact
      clientB.leaveRoom();
      expect(clientB.getSnapshot().room.connectionState).toBe('offline');

      await waitFor(() => clientA.getSnapshot().room.peerCount === 1);
      expect(clientA.getSnapshot().world.neighbors.every((n) => n.isSimulated)).toBe(true);
      expect(server.getHealth().connectedPeers).toBe(1);

      clientA.leaveRoom();
      await waitFor(() => server.getHealth().activeRooms === 0);
      expect(server.getHealth().connectedPeers).toBe(0);
    } finally {
      clientA.dispose();
      clientB.dispose();
    }
  });

  it('works with default globalThis.WebSocket factory and cleans up abruptly closed sockets', async () => {
    const server = await createRelayServer({ port: 0 });
    activeServers.push(server);

    const hostClient = createFocusRelay({
      storage: createMemoryStorage(),
      peerId: 'peer-host',
    });

    let rawPeerSocket: WsSocket | null = null;

    try {
      const code = await hostClient.createRoom('Host', server.wsUrl);
      expect(code).toMatch(/^COVE-\d{4}$/);

      rawPeerSocket = new WsSocket(server.wsUrl);
      if (rawPeerSocket.readyState !== WsSocket.OPEN) {
        await new Promise<void>((resolve, reject) => {
          rawPeerSocket!.once('open', () => resolve());
          rawPeerSocket!.once('error', reject);
        });
      }

      rawPeerSocket.send(
        JSON.stringify({
          type: 'join_room',
          roomCode: code,
          peerId: 'peer-ephemeral',
          displayName: 'Ephemeral Friend',
          phase: 'focus',
          statusLabel: 'Testing raw socket disconnect',
          island: hostClient.getSnapshot().world.homeIsland,
        })
      );

      await waitFor(() => hostClient.getSnapshot().room.peerCount === 2);
      expect(server.getHealth().connectedPeers).toBe(2);

      // Abrupt socket termination without sending leave_room -> server cleans up & notifies remaining peer
      rawPeerSocket.terminate();

      await waitFor(() => hostClient.getSnapshot().room.peerCount === 1);
      expect(server.getHealth().connectedPeers).toBe(1);
    } finally {
      rawPeerSocket?.terminate();
      hostClient.dispose();
    }
  });
});
