import axios from "axios";
import { freshAccessToken } from "@/lib/sessionRefresh";
import { begin, end } from "@/lib/client/activity";
import { emitRefusal, readRefusal } from "@/lib/account";

// Relative base URL: requests hit this app's own Next.js route handlers
// (src/app/api/**), which ARE the BFF (TypeScript, lives in this repo) and are
// the only thing allowed to talk to the Core Backend (tnt-go-freelancer-point-back-core).
// Never point this at the Core Backend directly from the browser.
const axiosInstance = axios.create({
  baseURL: "",
});

// Attach the JWT stored by AuthContext (see src/context/AuthContext.tsx)
// to every outgoing request, so the BFF route handler can forward it to the
// Core Backend as Authorization: Bearer <token>. A session opened through Yowyob One ID (SSO)
// is renewed first when its token is about to expire (see lib/sessionRefresh.ts).
type Tracked = { _trackId?: number };

axiosInstance.interceptors.request.use(async (config) => {
  if (typeof window !== "undefined") {
    // Alimente l'animation d'attente longue (plus de 5 s) pour TOUTE requête, lecture ou écriture.
    (config as typeof config & Tracked)._trackId = begin(String(config.method || "get").toLowerCase() !== "get");
    const token = await freshAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// La requête n'est plus « en cours », qu'elle réussisse ou échoue.
axiosInstance.interceptors.response.use(
  (response) => {
    end((response.config as Tracked | undefined)?._trackId);
    return response;
  },
  (error) => {
    end((error?.config as Tracked | undefined)?._trackId);
    // Compte restreint, suspendu ou banni, ou identité à vérifier : l'écran l'explique (l'erreur continue son chemin).
    const refusal = readRefusal(error);
    if (refusal) emitRefusal(refusal);
    return Promise.reject(error);
  },
);

export default axiosInstance;
