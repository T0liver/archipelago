export {
  createFocusRelay,
  DEFAULT_RELAY_URL,
  type FocusRelayOptions,
  type RelayWebSocketLike,
} from './FocusRelayClient.ts';

export {
  PERSISTENCE_STORAGE_KEY,
  createDefaultPersistedState,
  createMemoryStorage,
  createStarterTasks,
  loadPersistedState,
  resolveSafeStorage,
  savePersistedState,
  type PersistedFocusStateV1,
} from './persistence.ts';

export {
  buildSimulatedNeighbors,
  type UndockedNeighborPresence,
} from './simulatedNeighbors.ts';

export {
  AMBIENT_BOAT_DURATION_MS,
  CELEBRATION_BOAT_DURATION_MS,
  assembleNeighborsAndBridges,
  createBoatTransit,
  makeBridgeKey,
  pruneExpiredBoats,
  stepBridgeProgress,
  type BridgedNeighborhoodResult,
} from './bridgeBuilder.ts';
