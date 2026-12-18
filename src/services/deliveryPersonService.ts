// Thin client for this app's own BFF routes (src/app/api/freelancers/**),
// which proxy to the Core Backend's GofpFreelancerController /
// FreelancerLocationController. See those route handlers for DTO shape/TODOs.
import apiClient from "@/lib/axios";

export const updateDeliveryPerson = async (id: string, data: any) => {
  const response = await apiClient.put(`/api/freelancers/${id}`, data);
  return response.data;
};

export const deleteDeliveryPerson = async (id: string) => {
  const response = await apiClient.delete(`/api/freelancers/${id}`);
  return response.data;
};

export const updateLocation = async (
  id: string,
  latitude: number,
  longitude: number,
) => {
  const response = await apiClient.patch(`/api/freelancers/${id}/location`, {
    latitude,
    longitude,
  });
  return response.data;
};
