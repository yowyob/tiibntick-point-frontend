import axios from "axios";
import { freshAccessToken } from "@/lib/sessionRefresh";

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
axiosInstance.interceptors.request.use(async (config) => {
  if (typeof window !== "undefined") {
    const token = await freshAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

export default axiosInstance;
