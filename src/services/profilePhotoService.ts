import apiClient from "@/lib/axios";

/** L'image de ma photo (relue avec le jeton, d'où un blob), ou `null` si je n'en ai pas ou si le Kernel ne répond pas. */
export async function fetchMyPhotoBlob(): Promise<Blob | null> {
  const res = await apiClient.get("/api/me/photo", { responseType: "blob", validateStatus: (s) => s === 200 || s === 404 || s === 502 });
  return res.status === 200 ? (res.data as Blob) : null;
}
