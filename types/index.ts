import { UseCase } from "../base/use-case.base";

export type DTO = new (...args: unknown[]) => unknown | never;
export type MethodOf<T> = {
    [K in keyof T]: T[K] extends Function ? K : never;
}[keyof T];
export type Handler = UseCase["handle"];
export type Schema = {
    handler: Handler;
    request?: unknown;
    response?: unknown;
}