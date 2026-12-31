/** Un véhicule de la flotte du point relais, tel que le Core le renvoie (`/mine/fleet/vehicles`). */
export type VehicleStatus = "AVAILABLE" | "ASSIGNED" | "IN_MAINTENANCE" | "RETIRED";
export const VEHICLE_STATUSES: VehicleStatus[] = ["AVAILABLE", "ASSIGNED", "IN_MAINTENANCE", "RETIRED"];

/** Types proposés à l'enregistrement (les alias hérités MOTO/VELO/VOITURE ne sont pas proposés). */
export const VEHICLE_TYPES = ["BICYCLE", "MOTORCYCLE", "TRICYCLE", "CAR", "VAN", "TRUCK"] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export interface Vehicle {
  id: string;
  registrationNumber: string;
  brand: string;
  model: string;
  yearOfManufacture: number;
  type: string;
  capacity?: { maxWeightKg: number; maxVolumeM3: number } | null;
  status: VehicleStatus;
  assignedDelivererId?: string | null;
  odometerKm?: number;
  hasRefrigeration?: boolean;
  /** Les images du véhicule (six au plus), chemins du Core (D-406). */
  photoUrls?: string[];
  createdAt?: string;
}

/** Un livreur indépendant agréé que l'on peut mettre au volant : jamais de coordonnées. */
export interface DriverCandidate {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  rating?: number | null;
  totalDeliveries?: number | null;
  availability?: string | null;
}

export interface NewVehicle {
  registrationNumber: string;
  brand: string;
  model: string;
  yearOfManufacture: number;
  type: VehicleType;
  maxWeightKg: number;
  maxVolumeM3: number;
  hasRefrigeration: boolean;
}

export interface MaintenanceRequest {
  maintenanceType: "PREVENTIVE" | "CORRECTIVE" | "EMERGENCY";
  reason: string;
  scheduledDate?: string;
  technicianName?: string;
}
