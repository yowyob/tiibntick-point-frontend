// Shared by the login and MFA-confirm BFF routes: turns a Kernel LoginResult
// (accessToken + bare identity fields — no business profile) into the
// AuthResponse shape the frontend expects (firstName/lastName/userType/...),
// by calling GOFP's own GET /api/auth/me with the fresh token.
import { coreFetch } from "./coreBackend";

export interface KernelLoginResult {
  id: string;
  tenantId: string;
  actorId: string;
  username: string;
  email: string;
  accessToken: string;
  tokenType: string;
  expiresInSeconds: number;
}

interface GofpMeResponse {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  isActive: boolean;
  role: string;
  userType: string;
  clientId?: string;
  freelancerId?: string;
}

export async function buildAuthResponse(kernelResult: KernelLoginResult) {
  const authorization = `${kernelResult.tokenType} ${kernelResult.accessToken}`;
  const profile = await coreFetch<GofpMeResponse>("/api/auth/me", { authorization });
  return {
    token: kernelResult.accessToken,
    id: profile.id,
    firstName: profile.firstName,
    lastName: profile.lastName,
    email: profile.email,
    phone: profile.phone,
    userType: profile.userType,
    isActive: profile.isActive,
    clientId: profile.clientId,
    deliveryPersonId: profile.freelancerId,
  };
}
