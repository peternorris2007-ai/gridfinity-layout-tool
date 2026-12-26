import { handleRequest } from './privateSite';

// Workers rejects any export here that is not a handler, so constants live in privateSite.ts.
export default { fetch: handleRequest };
