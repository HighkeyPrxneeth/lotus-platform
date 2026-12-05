// Public entry point of @lotus/domain: the command engine, the read projections (snapshot and
// public feed) and the entity types the API, the chaincode and the research tools import.

export { execute } from "./execute.ts";
export { ANONYMITY_FLOOR, COMMANDS } from "./commands/index.ts";
export type {
  CommandContext,
  CommandHandler,
  CommandResult,
  ExecuteOptions,
} from "./commands/index.ts";
export { DomainError } from "./errors.ts";
export { WorkingState, type CommandStore, type Repository } from "./state.ts";
export {
  projectPublicFeed,
  projectSnapshot,
  publicFeed,
  publicLot,
  regionalRelease,
  snapshot,
  snapshotPrefixes,
  PUBLIC_FEED_PREFIXES,
  type Entities,
  type LotView,
  type PublicFeed,
  type PublicFeedOptions,
  type PublicLot,
  type RegionalRelease,
  type Snapshot,
} from "./projections.ts";
export { SEGMENT_CAPACITY } from "./segments.ts";
export { prefixUpperBound } from "./keys.ts";
export * from "./model.ts";
