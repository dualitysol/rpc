// rpc/decorators/typescript/rpc.ts
import { rpcRegistry } from '../../registry';

export interface MethodOptions {
    name: string;
    // Accept either `payload`/`response` keys (module or constructor),
    // or legacy `PayloadDtoFactory` / `ResponseDtoFactory` function names.
    payload?: any;
    response?: any;
    PayloadDtoFactory?: any;
    ResponseDtoFactory?: any;
}

export const Method = (options: MethodOptions) => (target: any) => {
    const requestSchema = options.payload ?? options.PayloadDtoFactory;
    const responseSchema = options.response ?? options.ResponseDtoFactory;
    rpcRegistry.register(options.name, target, requestSchema, responseSchema);
    return target;
}

// Experimental decorator helper (kept for reference) — not used by default.
// export function MethodExperimental<This, Args extends any[], Return>(options: MethodOptions) {
//     return (
//         target: (this: This, rawPayload: Buffer) => Return,
//         context: ClassMethodDecoratorContext<This, (this: This, payload: Args) => Return>
//     ) => {
//         return function(this: This, rawPayload: Buffer) {
//             const payload = (options.payload ?? options.PayloadDtoFactory)(rawPayload);
//             const response = target.call(this, payload);
//             return response;
//         }
//     };
// }