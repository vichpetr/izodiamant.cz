// Minimální typy pro node:async_hooks (Workers je poskytují přes nodejs_compat, @types/node tu nemáme).
declare module 'node:async_hooks' {
  export class AsyncLocalStorage<T> {
    getStore(): T | undefined;
    run<R>(store: T, callback: () => R): R;
  }
}
