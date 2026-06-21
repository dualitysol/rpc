import { UseCase } from "../base/use-case.base";
import { DTO, Handler, Schema } from "../types";

class RpcRegistry {
    private readonly methods: Record<string, symbol> = {};
    private readonly schemas: Record<symbol, Schema> = {};

    register(name: string, useCaseConstructor: any, requestSchema?: unknown, responseSchema?: unknown) {
        if (this.methods[name]) {
            throw new Error(`RPC method "${name}" is already registered`);
        }

        const registryName = Symbol.for(name);
        this.methods[name] = registryName;

        // Normalize handler: instantiate UseCase class per request and call its handle method.
        const useCase =new useCaseConstructor();

        this.schemas[registryName] = {
            handler: useCase.handle.bind(useCase) as Handler,
            response: responseSchema,
            request: requestSchema,
        };
    }

    getSchema(name: string): Schema {
        const registryName = this.methods[name];

        if (!registryName) throw new Error(`RPC method "${name}" is not registered`);

        return this.schemas[registryName];
    }
}

export const rpcRegistry = new RpcRegistry();