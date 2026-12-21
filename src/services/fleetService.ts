import axios from "@/lib/axios";
import type { DriverCandidate, MaintenanceRequest, NewVehicle, Vehicle } from "@/types/fleet";

/** Flotte du point relais : tout passe par le BFF de ce front, qui transmet au Core (lui seul décide des droits). */
const data = <T,>(res: { data: { data: T } }): T => res.data.data;
const base = (pointId: string) => `/api/relay-points/${pointId}/fleet`;

export async function listVehicles(pointId: string): Promise<Vehicle[]> {
  return data(await axios.get(`${base(pointId)}/vehicles`));
}
export async function registerVehicle(pointId: string, vehicle: NewVehicle): Promise<Vehicle> {
  return data(await axios.post(`${base(pointId)}/vehicles`, vehicle));
}
const act = async (pointId: string, vehicleId: string, action: string, body?: unknown): Promise<Vehicle> =>
  data(await axios.post(`${base(pointId)}/vehicles/${vehicleId}/${action}`, body ?? {}));

export const assignDriver = (pointId: string, vehicleId: string, driverId: string) => act(pointId, vehicleId, "driver", { driverId });
export const releaseDriver = (pointId: string, vehicleId: string) => act(pointId, vehicleId, "driver-release");
export const sendToMaintenance = (pointId: string, vehicleId: string, request: MaintenanceRequest) => act(pointId, vehicleId, "maintenance", request);
export const endMaintenance = (pointId: string, vehicleId: string) => act(pointId, vehicleId, "maintenance-complete");
export const retireVehicle = (pointId: string, vehicleId: string) => act(pointId, vehicleId, "retire");

/** Livreurs agréés dont le nom contient `q` (au moins deux lettres), ou, sans `q`, ceux qui conduisent déjà la flotte. */
export async function searchDrivers(pointId: string, q: string): Promise<DriverCandidate[]> {
  return data(await axios.get(`${base(pointId)}/drivers`, { params: { q } }));
}
export async function fleetDrivers(pointId: string): Promise<DriverCandidate[]> {
  return data(await axios.get(`${base(pointId)}/drivers`, { params: { assigned: 1 } }));
}
