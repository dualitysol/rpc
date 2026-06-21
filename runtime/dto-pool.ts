/**
 * @layra/rpc — DtoPool: zero-allocation pool of pre-created DTOs.
 *
 * Merges buffer pool + DTO view creation into a single pre-allocation step.
 * Every DTO+Buffer pair is created ONCE at startup and reused across requests.
 *
 * ── Usage ────────────────────────────────────────────────────
 *
 *   import { createDTO, SIZE } from './generated/create-user.dto';
 *   import { DtoPool } from '@layra/rpc/runtime';
 *
 *   const pool = new DtoPool(createDTO, SIZE, 10000);
 *
 *   // Hot path — zero allocations:
 *   const { dto, buf } = pool.acquire();
 *   chunk.copy(buf, 0);                          // write incoming data
 *   console.log(dto.email);                      // getter reads from buf
 *   pool.release({ dto, buf });
 */

export interface PoolItem {
  dto: any;
  buf: Buffer;
  index: number;
}

export class DtoPool {
  private readonly buffer: Buffer;
  private readonly freeList: PoolItem[];

  constructor(createDtoFn: (buf: Buffer) => any, slotSize: number, poolSize: number) {
    this.buffer = Buffer.allocUnsafe(slotSize * poolSize);
    this.freeList = new Array(poolSize);

    for (let i = 0; i < poolSize; i++) {
      const offset = i * slotSize;
      const buf = this.buffer.subarray(offset, offset + slotSize);
      const dto = createDtoFn(buf);
      this.freeList[i] = { dto, buf, index: i };
    }
  }

  acquire(): PoolItem | null {
    if (this.freeList.length === 0) return null;
    return this.freeList.pop()!;
  }

  release(item: PoolItem | null): void {
    if (item && typeof item.index === 'number') {
      this.freeList.push(item);
    }
  }

  available(): number {
    return this.freeList.length;
  }

  get isExhausted(): boolean {
    return this.freeList.length === 0;
  }
}
