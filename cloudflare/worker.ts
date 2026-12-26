import { handleRequest } from './privateSite';

// Workers rejects any other kind of export here, so constants live with their own code.
export { Workspace } from './workspace';
export default { fetch: handleRequest };
