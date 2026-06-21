// ═══════════════════════════════════════════════════════════════
//  @layra/rpc — Declarative DTOs with zero-allocation binary protocol
// ═══════════════════════════════════════════════════════════════

// ── Decorators ───────────────────────────────────────────────
export { Dto, Field, getDtoFields, getDtoMetadata } from './decorators/dto';
export type { FieldType, FieldDef, DtoMetadata } from './decorators/dto';
export { Method } from './decorators/typescript/rpc';
export type { MethodOptions } from './decorators/typescript/rpc';

// ── Runtime ──────────────────────────────────────────────────
export { DtoPool } from './runtime/dto-pool';
export type { PoolItem } from './runtime/dto-pool';
export { BufferPool, FixedBufferPool, defaultBufferPool } from './buffer-pool';

// ── Server ───────────────────────────────────────────────────
export { createServer } from './server';
export type { CreateServerOptions } from './server';

// ── Base Classes ─────────────────────────────────────────────
export { UseCase } from './base/use-case.base';
export { DTO } from './base/dto.base';
