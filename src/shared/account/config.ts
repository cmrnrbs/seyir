// Where accounts live: a Firebase project (Authentication and Firestore). Its two public identifiers go in
// account.config.json next to this file. While they are empty, the apps
// offer no account.
import file from './account.config.json';

export interface AccountConfig {
  apiKey: string;
  projectId: string;
  /** Where the services are; Google's unless a test or a local stand-in says otherwise. */
  authUrl: string;
  tokenUrl: string;
  storeUrl: string;
}

/** `localUrl` is the address of the stand-in server (tools/fake-account.mjs), for trying things out. */
export function accountConfig(localUrl = ''): AccountConfig | null {
  if (localUrl) {
    return { apiKey: 'local', projectId: 'seyir-local', authUrl: `${localUrl}/v1`, tokenUrl: `${localUrl}/v1/token`, storeUrl: `${localUrl}/v1` };
  }
  if (!file.apiKey || !file.projectId) return null;
  return {
    apiKey: file.apiKey,
    projectId: file.projectId,
    authUrl: 'https://identitytoolkit.googleapis.com/v1',
    tokenUrl: 'https://securetoken.googleapis.com/v1/token',
    storeUrl: 'https://firestore.googleapis.com/v1',
  };
}
