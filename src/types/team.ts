/** L'équipe d'un point relais, telle que le Core la renvoie (`/mine/team`) : des noms, jamais de coordonnées. */
export const TEAM_ROLES = ["RELAY_POINT_MANAGER", "RELAY_OPERATOR", "RELAY_POINT_DRIVER"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];
export const CONTRACTS = ["PERMANENT", "INDEPENDENT"] as const;
export type Contract = (typeof CONTRACTS)[number];

export interface TeamMember {
  id: string;
  userId: string;
  firstName?: string | null;
  lastName?: string | null;
  roleCode: TeamRole;
  contractType?: Contract | null;
  /** TEAM : ajouté par l'équipe ; FLEET : arrivé en prenant le volant d'un véhicule. */
  source: "TEAM" | "FLEET";
  createdAt?: string;
}

/** Ce que l'appelant est sur son point courant : de quoi composer la navigation, jamais de quoi décider (le Core décide). */
export interface Place {
  relayPointId: string;
  owner: boolean;
  roles: string[];
  permissions: string[];
}

/** Ajout : un compte TiiBnTick par son e-mail, ou un livreur choisi dans la liste (`driverId`). */
export interface NewMember {
  email?: string;
  driverId?: string;
  roleCode: TeamRole;
  contractType?: Contract;
}
