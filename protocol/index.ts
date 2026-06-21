import { Buffer } from 'buffer';

export interface ParsedRequest {
	token: Buffer; // zero-copy slice of original buffer (avoid string allocation)
	method: string;
	payload: Buffer; // zero-copy slice of original buffer
}

/**
 * Simple request format (byte layout):
 * [1 byte tokenLen][token][1 byte methodLen][method][payload...]
 *
 * parseRequest returns token/method as strings and payload as a Buffer slice (no copy).
 */
export function parseRequest(buf: Buffer): ParsedRequest {
	let offset = 0;
	if (buf.length < 2) throw new Error('buffer too small');
    // get token length
	const tokenLen = buf.readUInt8(offset); offset += 1;
	if (buf.length < offset + tokenLen + 1) throw new Error('truncated token');
	// zero-copy: take a slice for token (no string allocation)
	const token = buf.subarray(offset, offset + tokenLen);
	offset += tokenLen;
    // get method length
	const methodLen = buf.readUInt8(offset); offset += 1;
	if (buf.length < offset + methodLen) throw new Error('truncated method');
    // method is small, so we can afford to convert it to string (UTF-8)
	const method = buf.toString('utf8', offset, offset + methodLen);
	offset += methodLen;

	// payload is the remainder — use subarray to avoid copying
	const payload = buf.subarray(offset);

	return { token, method, payload };
}

export function sliceToken(buf: Buffer, tokenBuffer: Buffer): void {
    if (buf.length < 1) throw new Error('buffer too small for token length');
    const tokenLen = buf.readUInt8(0);
    if (buf.length < 1 + tokenLen) throw new Error('buffer too small for token');
    
    tokenBuffer.set(buf.subarray(1, 1 + tokenLen));
}

/** Helper to build a request buffer matching the format above (for tests/demos) */
export function createRequest(token: string, method: string, payload?: Buffer): Buffer {
	const tokenBuf = Buffer.from(token, 'utf8');
	const methodBuf = Buffer.from(method, 'utf8');
	const payloadBuf = payload ?? Buffer.alloc(0);

	const total = 1 + tokenBuf.length + 1 + methodBuf.length + payloadBuf.length;
	const out = Buffer.allocUnsafe(total);
	let off = 0;

	out.writeUInt8(tokenBuf.length, off); off += 1;
	tokenBuf.copy(out, off); off += tokenBuf.length;

	out.writeUInt8(methodBuf.length, off); off += 1;
	methodBuf.copy(out, off); off += methodBuf.length;

	payloadBuf.copy(out, off);
	return out;
}

/**
 * Frame a message body with a 4-byte big-endian length prefix.
 * This enables multiple messages per TCP connection (keep-alive style).
 */
export function frameMessage(body: Buffer): Buffer {
	const out = Buffer.allocUnsafe(4 + body.length);
	out.writeUInt32BE(body.length, 0);
	body.copy(out, 4);
	return out;
}

/**
 * Helper to create a framed request (length-prefix + body).
 */
export function createFramedRequest(token: string, method: string, payload?: Buffer): Buffer {
	const body = createRequest(token, method, payload);
	return frameMessage(body);
}

// Example usage (uncomment to run manually):
// const req = createRequest('secret', 'createUser', Buffer.from(JSON.stringify({ name: 'bob' })));
// const parsed = parseRequest(req);
// console.log(parsed.token, parsed.method, parsed.payload.toString());

export function dtoFactory<T>(DTOClass: new (data: Buffer) => T, data: Buffer) {
	return new DTOClass(data);
}