/* config.js — Firebase & Kognis runtime config (kognis-88c00). */
const envConfig =
  typeof window !== "undefined" && window.KOGNIS_CONFIG
    ? window.KOGNIS_CONFIG
    : {};

const viteClientId =
  typeof import.meta !== "undefined" &&
  import.meta.env &&
  import.meta.env.VITE_GOOGLE_CLIENT_ID
    ? import.meta.env.VITE_GOOGLE_CLIENT_ID
    : undefined;

export const googleClientId =
  envConfig.clientId || envConfig.googleClientId || viteClientId || "";

const projectId = envConfig.projectId || "kognis-88c00";

export const appConfig = {
  projectId,
  apiKey: envConfig.apiKey || envConfig.storeApiKey || "",
  authDomain: envConfig.authDomain || `${projectId}.firebaseapp.com`,
  storageBucket: envConfig.storageBucket || `${projectId}.appspot.com`,
  messagingSenderId: envConfig.messagingSenderId || "",
  appId: envConfig.appId || "",
  googleClientId,
  auth: { clientId: googleClientId },
  store: {
    type: envConfig.storeType || "none",
    endpoint: envConfig.storeEndpoint || "",
    apiKey: envConfig.storeApiKey || envConfig.apiKey || "",
    idToken: "",
  },
};

if (typeof window !== "undefined") {
  window.KOGNIS_CONFIG = { ...envConfig, ...appConfig };
}
