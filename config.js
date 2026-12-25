/* config.js — the single place the host page injects credentials/backend.
   Override at runtime before app.js boots via window.KOGNIS_CONFIG (merged in).
   Nothing here is a placeholder credential: both ids are empty until the host
   (or window.KOGNIS_CONFIG) supplies real values. */
const HOST = (typeof window !== 'undefined' && window.KOGNIS_CONFIG) || {};

export const appConfig = {
  auth: {
    clientId: typeof HOST.clientId === 'string' ? HOST.clientId : ''
  },
  store: {
    type:    HOST.storeType    || 'none',   // 'firestore-rest' | 'supabase' | 'none'
    endpoint: HOST.storeEndpoint || '',
    apiKey:  HOST.storeApiKey  || ''
  }
};
