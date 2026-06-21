import net, { Server } from 'node:net';
import { defaultBufferPool } from '../buffer-pool';
import { handleMessageBuffer } from '../dispatcher';

export interface CreateServerOptions {
    port: number;
}

export function createServer(): Server {
    const server = net.createServer((socket) => {
        // per-socket receive buffer and message queue
        let recvBuf = Buffer.alloc(0);
        const queue: Buffer[] = [];
        let processing = false;

        socket.on('data', (chunk: Buffer) => {
            recvBuf = Buffer.concat([recvBuf, chunk]);
            // extract all complete frames (4-byte BE length prefix)
            while (recvBuf.length >= 4) {
                const len = recvBuf.readUInt32BE(0);
                if (recvBuf.length >= 4 + len) {
                    const msg = recvBuf.subarray(4, 4 + len);
                    recvBuf = recvBuf.subarray(4 + len);
                    queue.push(msg);
                } else {
                    break;
                }
            }

            if (!processing && queue.length > 0) runQueue();
        });

        socket.on('error', (err) => {
            console.error('Socket error:', err);
            try { socket.destroy(); } catch (_) {}
        });

        socket.on('close', () => {
            // socket closed — queued messages will be dropped
        });

        async function runQueue() {
            processing = true;
            while (queue.length > 0) {
                const msg = queue.shift()!;
                try {
                    const res = await handleMessageBuffer(msg);
                    if (res) {
                        const { body, release } = res;
                        const header = Buffer.allocUnsafe(4);
                        header.writeUInt32BE(body.length, 0);
                        // send header then body; release pooled buffers after write
                        socket.write(header);
                        socket.write(body, () => {
                            if (release) defaultBufferPool.release(body);
                        });
                    } else {
                        // send empty frame to indicate no body
                        const header = Buffer.allocUnsafe(4);
                        header.writeUInt32BE(0, 0);
                        socket.write(header);
                    }
                } catch (err) {
                    console.error('Error handling request:', err);
                    try { socket.destroy(); } catch (_) {}
                    break;
                }
            }
            processing = false;
        }
    });

    return server;
}