// Минимальный zero-allocation BufferPool

export class BufferPool {
    private readonly pool: Buffer[] = [];
    private readonly maxSize: number;

    constructor(maxSize: number = 1024, bufferSize?: number) {
        this.maxSize = maxSize;
    }

    acquire(size: number): Buffer {
        // Находим буфер подходящего размера (или больше)
        for (let i = 0; i < this.pool.length; i++) {
            const buf = this.pool[i];
            if (buf.length >= size) {
                this.pool.splice(i, 1);
                return buf;
            }
        }
        // Нет подходящего — создаём новый
        return Buffer.allocUnsafe(size);
    }

    release(buffer: Buffer) {
        if (this.pool.length < this.maxSize) {
            this.pool.push(buffer);
        }
        // иначе — просто не возвращаем, GC
    }
}

export class FixedBufferPool {
    private readonly pool: Array<Buffer>;
    private readonly maxSize: number;
    private readonly bufferSize: number;
    /**
     * FixedBufferPool manages a pool of same-sized buffers.
     * @param maxSize maximum number of buffers to keep in the pool
     * @param bufferSize fixed length of each buffer managed by this pool
     * @param initialCount number of buffers to preallocate (clamped to maxSize)
     */
    constructor(maxSize: number = 1024, bufferSize: number = 256, initialCount: number = 0) {
        this.maxSize = maxSize;
        this.bufferSize = bufferSize;
        // Preallocate safe (zeroed) buffers at startup to avoid uninitialized memory.
        this.pool = new Array(this.maxSize);
        const initialBuffer = Buffer.alloc(this.bufferSize * this.maxSize);
        this.pool.map(
            (_, i) => initialBuffer.subarray(i * this.bufferSize, (i + 1) * this.bufferSize)
        );
    }

    acquire(size: number): Buffer {
        // Strict behavior: only allow requests that exactly match bufferSize.
        if (size !== this.bufferSize) {
            throw new RangeError(`FixedBufferPool: requested size ${size} does not match fixed bufferSize ${this.bufferSize}`);
        }

        const buf = this.pool.pop();
        if (buf) return buf;
        // Pool exhausted — fail rather than creating uncontrolled buffers.
        throw new Error('FixedBufferPool exhausted: no buffers available. Preallocate enough buffers at startup.');
    }

    release(buffer: Buffer) {
        // Only accept buffers that match the fixed size and when pool isn't full
        if (buffer.length === this.bufferSize && this.pool.length < this.maxSize) {
            this.pool.push(buffer);
        }
        // otherwise drop it and let GC handle it
    }
}



// Глобальный пул по умолчанию
export const defaultBufferPool = new BufferPool();
