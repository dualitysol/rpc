export abstract class UseCase {
    abstract handle(dto: unknown): unknown | Promise<unknown>;

    /**
     * Return a marker that the server recognizes. The server will allocate a
     * buffer and construct the actual response DTO from these args.
     */
    protected response<ResponseTuple extends any[]>(...args: ResponseTuple): { __responseArgs: ResponseTuple } {
        return { __responseArgs: args };
    }
}