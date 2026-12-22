/**
 * DSH Decision — host entry.
 *
 * The public bundle entry is intentionally thin: DSH loads this module in the
 * Host process, while the browser half is delivered through `client.js`.
 */
export { name, inject, apply } from './src/host/index.js'
