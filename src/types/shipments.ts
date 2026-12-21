/** Un envoi du propriétaire : une annonce du Core (les champs lus ici seulement). */
export interface Shipment {
  id: string;
  title: string;
  status: string;
  pricingMode?: string;
  amount?: number | null;
  currency?: string | null;
  createdAt?: string;
  trackingCode?: string | null;
  recipientFirstName?: string | null;
  recipientLastName?: string | null;
  shipperFirstName?: string | null;
  shipperLastName?: string | null;
  deliveryAddress?: { address?: { street?: string; city?: string } } | null;
  assignedFreelancerId?: string | null;
  destinationRelayPointId?: string | null;
}

/** Candidature d'un livreur (`/subscriptions` du Core). `subscriptionId` est l'identifiant de la réponse. */
export interface ShipmentResponse {
  subscriptionId: string;
  freelancerId: string;
  firstName: string;
  lastName: string;
  rating: number | null;
  totalDeliveries?: number;
  vehicleType?: string;
  proposedAmount: number | null;
  currency: string;
  message: string;
  status: string;
}

export type SelectionMode = "ESCROW" | "CASH" | "FUND";
export interface SelectionChallenge {
  intentId: string;
  mode: SelectionMode;
  amount: number;
  currency: string;
  platformShare?: number;
  courierShare?: number;
  challengeToken?: string;
  codePreview?: string;
  guarantee?: { amount: number; challengeToken: string; codePreview?: string };
}
