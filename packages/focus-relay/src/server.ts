import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { WebSocketServer, WebSocket as WsSocket } from 'ws';
import type {
  FocusPhase,
  IslandState,
  NeighborIslandPresence,
  RelayClientMessage,
  RelayServerMessage,
  SharedRoomTimerState,
} from '@archipelago/schema';

export const RELAY_SERVER_VERSION = '0.1.0';

export interface RelayServerOptions {
  port?: number;
  host?: string;
  staticDir?: string;
}

export interface RelayHealthResponse {
  ok: true;
  version: typeof RELAY_SERVER_VERSION;
  activeRooms: number;
  connectedPeers: number;
}

export interface RelayServerHandle {
  readonly port: number;
  readonly host: string;
  readonly httpUrl: string;
  readonly wsUrl: string;
  getHealth(): RelayHealthResponse;
  close(): Promise<void>;
}

interface ConnectedPeerRecord {
  socket: WsSocket;
  peerId: string;
  displayName: string;
  phase: FocusPhase;
  statusLabel: string;
  island: IslandState;
  roomCode: string;
}

interface RoomState {
  code: string;
  peers: Map<WsSocket, ConnectedPeerRecord>;
  sharedTimer?: SharedRoomTimerState;
}

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function sendWsMessage(socket: WsSocket, msg: RelayServerMessage): void {
  if (socket.readyState === WsSocket.OPEN) {
    socket.send(JSON.stringify(msg));
  }
}

function toPeerPresence(record: ConnectedPeerRecord): Omit<NeighborIslandPresence, 'dockIndex'> {
  return {
    peerId: record.peerId,
    displayName: record.displayName,
    isSimulated: false,
    phase: record.phase,
    statusLabel: record.statusLabel,
    island: record.island,
  };
}

function serveStaticOrSpa(
  req: IncomingMessage,
  res: ServerResponse,
  resolvedStaticRoot: string,
  pathname: string
): boolean {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return false;
  }

  let decodedPathname: string;
  try {
    decodedPathname = decodeURIComponent(pathname);
  } catch {
    return false;
  }

  const relativePath = decodedPathname === '/' ? 'index.html' : `.${decodedPathname}`;
  const candidatePath = path.resolve(resolvedStaticRoot, relativePath);

  // Strict directory traversal guard
  if (
    candidatePath !== resolvedStaticRoot &&
    !candidatePath.startsWith(resolvedStaticRoot + path.sep)
  ) {
    sendJson(res, 403, { ok: false, error: 'Forbidden' });
    return true;
  }

  let fileToServe: string | null = null;
  if (fs.existsSync(candidatePath)) {
    const stat = fs.statSync(candidatePath);
    if (stat.isFile()) {
      fileToServe = candidatePath;
    } else if (stat.isDirectory()) {
      const indexInsideDir = path.join(candidatePath, 'index.html');
      if (fs.existsSync(indexInsideDir) && fs.statSync(indexInsideDir).isFile()) {
        fileToServe = indexInsideDir;
      }
    }
  }

  // SPA fallback to index.html for extensionless client routes
  if (!fileToServe && path.extname(decodedPathname) === '') {
    const rootIndex = path.join(resolvedStaticRoot, 'index.html');
    if (fs.existsSync(rootIndex) && fs.statSync(rootIndex).isFile()) {
      fileToServe = rootIndex;
    }
  }

  if (!fileToServe) {
    return false;
  }

  const ext = path.extname(fileToServe).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  setCorsHeaders(res);
  res.writeHead(200, { 'Content-Type': contentType });

  if (req.method === 'HEAD') {
    res.end();
    return true;
  }

  const stream = fs.createReadStream(fileToServe);
  stream.on('error', () => {
    if (!res.headersSent) {
      sendJson(res, 500, { ok: false, error: 'Failed to read static asset' });
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
  return true;
}

export async function createRelayServer(
  options: RelayServerOptions = {}
): Promise<RelayServerHandle> {
  const requestedPort = options.port ?? 4318;
  const host = options.host ?? '127.0.0.1';
  const resolvedStaticRoot =
    options.staticDir && fs.existsSync(options.staticDir)
      ? path.resolve(options.staticDir)
      : null;

  const rooms = new Map<string, RoomState>();
  const socketToRoom = new Map<WsSocket, string>();

  const generateUniqueRoomCode = (): string => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const digits = 1000 + Math.floor(Math.random() * 9000);
      const code = `COVE-${digits}`;
      if (!rooms.has(code)) {
        return code;
      }
    }
    return `COVE-${Date.now().toString().slice(-4)}`;
  };

  const getHealth = (): RelayHealthResponse => {
    let connectedPeers = 0;
    let activeRooms = 0;
    for (const room of rooms.values()) {
      if (room.peers.size > 0) {
        activeRooms += 1;
        connectedPeers += room.peers.size;
      }
    }
    return {
      ok: true,
      version: RELAY_SERVER_VERSION,
      activeRooms,
      connectedPeers,
    };
  };

  const getOtherPeersForSocket = (
    room: RoomState,
    excludeSocket: WsSocket,
    excludePeerId: string
  ): Omit<NeighborIslandPresence, 'dockIndex'>[] => {
    const others: Omit<NeighborIslandPresence, 'dockIndex'>[] = [];
    for (const [sock, rec] of room.peers.entries()) {
      if (sock === excludeSocket || rec.peerId === excludePeerId) continue;
      others.push(toPeerPresence(rec));
    }
    return others;
  };

  const broadcastPeersUpdated = (room: RoomState, skipSocket?: WsSocket) => {
    for (const [sock, rec] of room.peers.entries()) {
      if (sock === skipSocket) continue;
      sendWsMessage(sock, {
        type: 'room_peers_updated',
        roomCode: room.code,
        peers: getOtherPeersForSocket(room, sock, rec.peerId),
      });
    }
  };

  const removeSocketFromCurrentRoom = (socket: WsSocket) => {
    const currentCode = socketToRoom.get(socket);
    if (!currentCode) return;
    socketToRoom.delete(socket);

    const room = rooms.get(currentCode);
    if (!room) return;
    room.peers.delete(socket);

    if (room.peers.size === 0) {
      rooms.delete(currentCode);
    } else {
      broadcastPeersUpdated(room);
    }
  };

  const httpServer = http.createServer((req, res) => {
    setCorsHeaders(res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url ?? '/', `http://${host}`);
    const pathname = parsedUrl.pathname;

    if (pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      sendJson(res, 200, getHealth());
      return;
    }

    if (resolvedStaticRoot && serveStaticOrSpa(req, res, resolvedStaticRoot, pathname)) {
      return;
    }

    if (pathname === '/' && !resolvedStaticRoot) {
      sendJson(res, 200, {
        name: '@archipelago/focus-relay',
        ok: true,
        version: RELAY_SERVER_VERSION,
        wsEndpoint: '/ws',
        healthEndpoint: '/api/health',
      });
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
  });

  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname = '/';
    try {
      pathname = new URL(req.url ?? '/', `http://${host}`).pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== '/ws') {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws: WsSocket) => {
    ws.on('message', (rawData) => {
      let msg: RelayClientMessage;
      try {
        const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        msg = JSON.parse(text) as RelayClientMessage;
      } catch {
        sendWsMessage(ws, { type: 'error', message: 'Malformed JSON relay message.' });
        return;
      }

      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
        sendWsMessage(ws, { type: 'error', message: 'Invalid relay message envelope.' });
        return;
      }

      switch (msg.type) {
        case 'join_room': {
          if (!msg.peerId || !msg.island) {
            sendWsMessage(ws, {
              type: 'error',
              message: 'join_room requires peerId and island.',
            });
            return;
          }

          removeSocketFromCurrentRoom(ws);

          const targetCode =
            msg.roomCode && msg.roomCode.trim().length > 0
              ? msg.roomCode.trim().toUpperCase()
              : generateUniqueRoomCode();

          let room = rooms.get(targetCode);
          if (!room) {
            room = {
              code: targetCode,
              peers: new Map(),
            };
            rooms.set(targetCode, room);
          }

          // Evict any stale duplicate socket with the identical peerId in this room
          for (const [existingSock, existingRec] of room.peers.entries()) {
            if (existingRec.peerId === msg.peerId && existingSock !== ws) {
              room.peers.delete(existingSock);
              socketToRoom.delete(existingSock);
            }
          }

          const record: ConnectedPeerRecord = {
            socket: ws,
            peerId: msg.peerId,
            displayName: msg.displayName?.trim() || 'Wanderer',
            phase: msg.phase ?? 'idle',
            statusLabel: msg.statusLabel ?? '',
            island: msg.island,
            roomCode: targetCode,
          };

          room.peers.set(ws, record);
          socketToRoom.set(ws, targetCode);

          sendWsMessage(ws, {
            type: 'room_joined',
            roomCode: targetCode,
            selfPeerId: record.peerId,
            peers: getOtherPeersForSocket(room, ws, record.peerId),
            ...(room.sharedTimer ? { sharedTimer: room.sharedTimer } : {}),
          });

          broadcastPeersUpdated(room, ws);
          break;
        }

        case 'update_presence': {
          const code = socketToRoom.get(ws);
          const room = code ? rooms.get(code) : undefined;
          const record = room?.peers.get(ws);
          if (!room || !record) {
            sendWsMessage(ws, { type: 'error', message: 'Not joined to a room.' });
            return;
          }

          record.phase = msg.phase;
          record.statusLabel = msg.statusLabel;
          record.island = msg.island;

          broadcastPeersUpdated(room, ws);
          break;
        }

        case 'send_boat': {
          const code = socketToRoom.get(ws);
          const room = code ? rooms.get(code) : undefined;
          const record = room?.peers.get(ws);
          if (!room || !record) {
            sendWsMessage(ws, { type: 'error', message: 'Not joined to a room.' });
            return;
          }

          const timestampMs = Date.now();
          for (const [peerSock] of room.peers.entries()) {
            if (peerSock === ws) continue;
            sendWsMessage(peerSock, {
              type: 'boat_dispatched',
              fromPeerId: record.peerId,
              kind: msg.kind,
              ...(msg.caption !== undefined ? { caption: msg.caption } : {}),
              timestampMs,
            });
          }
          break;
        }

        case 'sync_timer': {
          const code = socketToRoom.get(ws);
          const room = code ? rooms.get(code) : undefined;
          const record = room?.peers.get(ws);
          if (!room || !record) {
            sendWsMessage(ws, { type: 'error', message: 'Not joined to a room.' });
            return;
          }

          const synced: SharedRoomTimerState = {
            enabled: Boolean(msg.sharedTimerEnabled),
            phase: msg.phase,
            isRunning: Boolean(msg.isRunning),
            remainingSeconds: msg.remainingSeconds,
            totalPhaseSeconds: msg.totalPhaseSeconds,
          };
          room.sharedTimer = synced;

          for (const [peerSock] of room.peers.entries()) {
            if (peerSock === ws) continue;
            sendWsMessage(peerSock, {
              type: 'timer_synced',
              enabled: synced.enabled,
              phase: synced.phase,
              isRunning: synced.isRunning,
              remainingSeconds: synced.remainingSeconds,
              totalPhaseSeconds: synced.totalPhaseSeconds,
            });
          }
          break;
        }

        case 'leave_room': {
          removeSocketFromCurrentRoom(ws);
          break;
        }

        default: {
          sendWsMessage(ws, { type: 'error', message: 'Unsupported relay message type.' });
          break;
        }
      }
    });

    ws.on('close', () => {
      removeSocketFromCurrentRoom(ws);
    });

    ws.on('error', () => {
      removeSocketFromCurrentRoom(ws);
    });
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => {
      httpServer.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      httpServer.off('error', onError);
      resolve();
    };
    httpServer.once('error', onError);
    httpServer.once('listening', onListening);
    httpServer.listen(requestedPort, host);
  });

  const address = httpServer.address() as AddressInfo;
  const boundPort = address.port;
  let closed = false;

  return {
    port: boundPort,
    host,
    httpUrl: `http://${host}:${boundPort}`,
    wsUrl: `ws://${host}:${boundPort}/ws`,
    getHealth,
    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      rooms.clear();
      socketToRoom.clear();

      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch {
          // Ignore socket termination errors
        }
      }

      await new Promise<void>((resolve) => {
        wss.close(() => resolve());
      });

      if (typeof httpServer.closeAllConnections === 'function') {
        httpServer.closeAllConnections();
      }

      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    },
  };
}
