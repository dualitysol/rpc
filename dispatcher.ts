import { parseRequest } from './protocol';
import { rpcRegistry } from './registry';
import { defaultBufferPool } from './buffer-pool';

export type ResponseResult = { body: Buffer; release: boolean } | null;

/**
 * Handle a single request message buffer (no length prefix).
 * Returns a Buffer and a flag whether the buffer was acquired from the pool
 * (caller should release pooled buffers after sending).
 */
export async function handleMessageBuffer(message: Buffer): Promise<ResponseResult> {
    const { token, method, payload: data } = parseRequest(message);
    const schema = rpcRegistry.getSchema(method);
    const handler = schema.handler;
    const requestSchema = schema.request;
    const responseSchema = schema.response;

    // Build payload DTO using different possible schema shapes
    let payload: any = undefined;
    if (requestSchema) {
        if (typeof requestSchema === 'function') {
            const protoNames = Object.getOwnPropertyNames((requestSchema as any).prototype || {});
            if (protoNames.length > 1) {
                payload = new (requestSchema as any)(data);
            } else {
                // treat as factory function
                payload = (requestSchema as any)(data);
            }
        } else if (typeof (requestSchema as any).createDTO === 'function') {
            payload = (requestSchema as any).createDTO(data);
        } else {
            // unknown schema shape — pass raw buffer
            payload = data;
        }
    }

    const result = await handler(payload);

    // If handler already returned a Buffer — return it as-is (caller won't release)
    if (Buffer.isBuffer(result)) {
        return { body: result, release: false };
    }

    // If handler returned a response marker { __responseArgs }
    if (result && Array.isArray((result as any).__responseArgs)) {
        const args = (result as any).__responseArgs;

        if (!responseSchema) {
            return { body: Buffer.alloc(0), release: false };
        }

        // If responseSchema exposes a fast writer
        if (typeof (responseSchema as any).writeToBuffer === 'function' && typeof (responseSchema as any).SIZE === 'number') {
            const size = (responseSchema as any).SIZE;
            const resBuf = defaultBufferPool.acquire(size);
            try {
                (responseSchema as any).writeToBuffer(resBuf, 0, ...args);
                return { body: resBuf, release: true };
            } catch (e) {
                defaultBufferPool.release(resBuf);
                throw e;
            }
        }

        // If responseSchema is a constructor that accepts buffer + args
        if (typeof responseSchema === 'function') {
            const size = (responseSchema as any)._layout?.size ?? 0;
            if (size > 0) {
                const resBuf = defaultBufferPool.acquire(size);
                try {
                    // call constructor to populate buffer
                    new (responseSchema as any)(resBuf, ...args);
                    return { body: resBuf, release: true };
                } catch (e) {
                    defaultBufferPool.release(resBuf);
                    throw e;
                }
            }
        }

        // fallback: JSON encode response args
        return { body: Buffer.from(JSON.stringify(args)), release: false };
    }

    // Nothing to send
    return null;
}
