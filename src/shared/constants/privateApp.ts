import { GITHUB_REPO_URL } from './links';

/** The privately hosted copy, which has its own name, look and header. */
export const PRIVATE_APP = (import.meta.env.VITE_SELF_HOSTED as string | undefined) === '1';

/** The licence (AGPL) requires a link to the code that is actually running. */
export const SOURCE_URL = PRIVATE_APP
  ? 'https://github.com/peternorris2007-ai/gridfinity-layout-tool'
  : GITHUB_REPO_URL;
