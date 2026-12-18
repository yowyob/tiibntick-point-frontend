import axios from "@/lib/axios";

const API_URL = "/api/auth";

export interface AuthResponse {
  mfaRequired?: false;
  token: string;
  id: string;
  lastName: string;
  firstName: string;
  email: string;
  phone: string;
  userType: "ADMIN" | "CLIENT" | "LIVREUR";
  isActive: boolean;
  clientId?: string;
  deliveryPersonId?: string;
}

// The Kernel account used to log in may have MFA enabled (email OTP) — the
// BFF's /api/auth/login returns this intermediate shape instead of a final
// AuthResponse in that case. See RemindContexte.md "Découverte critique" for
// why a plain email+password call can't always complete login in one step.
export interface MfaChallenge {
  mfaRequired: true;
  mfaToken: string;
  channel: string;
}

export const login = async (
  email: string,
  password: string,
): Promise<AuthResponse | MfaChallenge> => {
  try {
    const response = await axios.post(`${API_URL}/login`, {
      email,
      password,
    });
    return response.data;
  } catch (error: any) {
    if (error.response && error.response.data && error.response.data.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Une erreur s'est produite lors de la connexion.");
  }
};

export const confirmLoginMfa = async (
  mfaToken: string,
  code: string,
): Promise<AuthResponse> => {
  try {
    const response = await axios.post(`${API_URL}/login/mfa/confirm`, {
      mfaToken,
      code,
    });
    return response.data;
  } catch (error: any) {
    if (error.response && error.response.data && error.response.data.message) {
      throw new Error(error.response.data.message);
    }
    throw new Error("Code de vérification invalide ou expiré.");
  }
};
