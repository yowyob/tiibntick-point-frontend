import apiClient from '@/lib/axios';
import { freshAccessToken } from '@/lib/sessionRefresh';

const API_URL = '/api/announcements';

export enum AddressType {
  PRIMARY = "PRIMARY",
  SECONDARY = "SECONDARY"
}

export type AddressDTO = {
  street: string;
  city: string;
  district: string;
  country: string;
  description?: string;
  type: AddressType;
  latitude?: number;
  longitude?: number;
};

export type PacketDTO = {
  weight?: number;
  width?: number;
  height?: number;
  length?: number;
  fragile: boolean;
  description?: string;
  photoPacket?: string;
  isPerishable: boolean;
  thickness?: number;
  designation: string;
};

export type PackageCreationPayload = {
  clientId: string;
  title: string;
  description?: string;
  recipientFirstName: string;
  recipientLastName: string;

  recipientEmail: string;
  recipientPhone: string;
  shipperFirstName: string;
  shipperLastName: string;
  shipperEmail: string;
  shipperPhone: string;
  amount: number;
  signatureUrl?: string | null;
  paymentMethod: string;
  transportMethod: string;
  distance?: number;
  duration?: number;

  pickupAddress: AddressDTO;
  deliveryAddress: AddressDTO;
  packet: PacketDTO;
};

export const packageService = {
  createPackage: async (payload: PackageCreationPayload) => {
    try {
      const response = await apiClient.post(API_URL, payload);
      return response.data;
    } catch (error: any) {
      console.error('Error creating package/announcement:', error.response?.data || error.message);
      throw error;
    }
  }
};

export default packageService;

// Add this at the bottom of src/services/packageService.ts

// Kept only so files mid-migration away from the mock's {success,data} envelope
// still type-check; the real BFF never returns this shape. Do not use in new code.
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

/** En-tête d'autorisation de la session ; le jeton d'une session SSO est renouvelé avant d'expirer. */
async function authHeader(): Promise<Record<string, string>> {
  const token = await freshAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/**
 * Calls this app's own Next.js route handlers (src/app/api/**) — the BFF.
 * `path` is always relative (e.g. "/api/relay-points"); the BFF route is the
 * only thing allowed to talk to the Core Backend (tnt-go-freelancer-point-back-core).
 * Attaches the user's JWT so the route handler can forward it.
 */
export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(await authHeader()),
      ...options.headers,
    },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => undefined);
  if (!res.ok) {
    const message = body?.message ?? body?.detail ?? res.statusText;
    throw new ApiError(res.status, message);
  }
  return body as T;
}

/**
 * @deprecated the real BFF doesn't wrap responses in {success,data} — call
 * apiFetch<T> directly and use the result as-is. Kept only for call sites
 * not yet migrated off the mock envelope.
 */
export function unwrapData<T>(response: ApiResponse<T> | T): T {
  if (response && typeof response === "object" && "success" in response) {
    const wrapped = response as ApiResponse<T>;
    if (!wrapped.success || wrapped.data === undefined) {
      throw new ApiError(500, wrapped.error ?? "Réponse invalide");
    }
    return wrapped.data;
  }
  return response as T;
}