// Node-only host-policy tests import the Worker entrypoint, but never run DOs.
// Real password RPC integration uses esbuild + workerd, without this alias.
export class DurableObject {}
