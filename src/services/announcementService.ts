// ----- ./src/services/announcementService.ts -----
// Calls this app's own BFF routes (src/app/api/announcements/**), which proxy
// to the Core Backend (tnt-go-freelancer-point-back-core) and do the DTO
// shape mapping (nested AddressDTO <-> flat UI address). See RemindContexte.md.
import apiClient from "@/lib/axios";

export interface AnnouncementResponseDTO {
  id: string;
  status: string;
  title: string;
  amount: number;
  description?: string;
  pickupAddress?: any;
  deliveryAddress?: any;
  [key: string]: any;
}

export interface SubscriptionResponseDTO {
  subscriptionId: string;
  deliveryPersonId: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  rating?: number;
}

// Fetch all announcements created by this client.
export const getAnnouncementByClientId = async (
  clientId: string,
): Promise<AnnouncementResponseDTO[]> => {
  try {
    const res = await apiClient.get(`/api/announcements/client/${clientId}`);
    return res.data ?? [];
  } catch (e) {
    console.error("Error fetching client announcements:", e);
    return [];
  }
};

export const deleteAnnouncement = async (id: string): Promise<void> => {
  await apiClient.delete(`/api/announcements/${id}`);
};

export const publishAnnouncement = async (id: string): Promise<any> => {
  const res = await apiClient.patch(`/api/announcements/${id}/publish`);
  return res.data;
};

// `payload` must match AnnouncementRequestDTO's field names (title, recipientFirstName, ...).
export const updateAnnouncement = async (
  id: string,
  payload: any,
): Promise<any> => {
  const res = await apiClient.put(`/api/announcements/${id}`, payload);
  return res.data;
};

// Freelancer candidatures for one announcement.
export const getSubscriptions = async (
  annId: string,
): Promise<SubscriptionResponseDTO[]> => {
  try {
    const res = await apiClient.get(`/api/announcements/${annId}/subscriptions`);
    return (res.data ?? []).map((r: any) => ({
      subscriptionId: r.subscriptionId,
      deliveryPersonId: r.freelancerId,
      firstName: r.firstName,
      lastName: r.lastName,
      phone: r.phone,
      email: r.email,
      rating: r.rating,
    }));
  } catch (e) {
    console.error("Error fetching subscriptions:", e);
    return [];
  }
};

// Currently unused by any page (dead import in client/page.tsx), but correctly
// wired for when it is.
export const assignDeliveryPerson = async (
  annId: string,
  devId: string,
): Promise<any> => {
  const res = await apiClient.post(`/api/announcements/${annId}/assign`, {
    freelancerId: devId,
  });
  return res.data;
};

// Announcements open for candidature. The mock's "PENDING" status doesn't
// exist on the backend (AnnouncementStatus is DRAFT/PUBLISHED/IN_NEGOTIATION/
// ASSIGNED/CANCELLED/COMPLETED) — PUBLISHED is its real equivalent ("open for
// candidature"). Confirm this mapping before relying on it.
export const getPublishedAnnouncements = async (): Promise<
  AnnouncementResponseDTO[]
> => {
  try {
    const res = await apiClient.get("/api/announcements");
    return (res.data ?? []).filter((d: any) => d.status === "PUBLISHED");
  } catch (e) {
    console.error("Error in getPublishedAnnouncements:", e);
    return [];
  }
};

// Deliveries currently assigned to a freelancer.
export const getDeliveryPersonSubscriptions = async (
  id: string,
): Promise<any[]> => {
  try {
    const res = await apiClient.get(`/api/v1/deliveries/freelancer/${id}`);
    return res.data ?? [];
  } catch (e) {
    console.error("Error getting deliverer subscriptions:", e);
    return [];
  }
};

// `payload` must already be AnnouncementRequestDTO-shaped (see
// deliveryFrontendService.orderDelivery for the legacy-shape adapter used by
// the expedition tunnel's payment step).
export const createAnnouncement = async (payload: any): Promise<any> => {
  const res = await apiClient.post("/api/announcements", payload);
  return res.data;
};
