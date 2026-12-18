// ----- ./src/services/clientService.ts -----
// Thin client for this app's own BFF routes (src/app/api/clients/**), which
// proxy to the Core Backend's ClientController. All DTO shaping/mapping
// happens in those route handlers, not here.
import apiClient from "@/lib/axios";

export const updateClient = async (id: string, data: any) => {
  const response = await apiClient.put(`/api/clients/${id}`, data);
  return response.data;
};

export const checkEmail = async (email: string): Promise<boolean> => {
  try {
    const response = await apiClient.get<boolean>(`/api/clients/check-email?email=${encodeURIComponent(email)}`);
    return !!response.data;
  } catch {
    return false;
  }
};

export const checkNationalId = async (id: string): Promise<boolean> => {
  try {
    const response = await apiClient.get<boolean>(`/api/clients/check-national-id?nationalId=${encodeURIComponent(id)}`);
    return !!response.data;
  } catch {
    return false;
  }
};

export const deleteClient = async (id: string) => {
  const response = await apiClient.delete(`/api/clients/${id}`);
  return response.data;
};

export const createClient = async (data: any) => {
  // TODO(core-connection): the BFF route (src/app/api/clients/route.ts) also
  // requires photoCard/loyaltyStatus downstream, which this form doesn't
  // collect today — the Core Backend will reject with a 400 until resolved.
  const response = await apiClient.post("/api/clients", data);
  return response.data;
};
