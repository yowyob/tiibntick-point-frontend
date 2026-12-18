// ----- ./src/services/deliveryFrontendService.ts -----
import apiClient from "@/lib/axios";
import { apiFetch, unwrapData } from "@/services/packageService";
import { Delivery, DeliveryStatus } from "@/types/delivery";
import { DeliverRequest, RequestStatus } from "@/types/deliverRequest";
import type { ApiResponse } from "@/types/relayPoint";
import { toAddressDTO } from "@/lib/addressMapping";

// UC4: Order a delivery.
//
// There is no "/api/deliveries" creation endpoint on the real backend — creating
// a shipment IS creating an announcement (POST /api/announcements, via this
// app's own BFF route src/app/api/announcements/route.ts), the same resource
// `packageService.createPackage` (used by src/app/expedition/page.tsx) already
// targets. This function receives the legacy "Delivery"-shaped payload built by
// PaymentStepExpedition.tsx (sender/recipient/contains) and adapts it into
// AnnouncementRequestDTO client-side (the BFF's POST /api/announcements is a
// pass-through, it doesn't reshape the body) before posting.
//
// NOTE FOR REVIEW: having two call sites (expedition/page.tsx via packageService,
// and PaymentStepExpedition.tsx via this function) both posting to /api/announcements
// with differently-shaped payloads looks like a leftover duplication from the
// expedition tunnel's history — worth confirming which step is the actual final
// submission in the current UI flow (see RemindContexte.md, point 6).
//
// The legacy payload also doesn't collect amount/paymentMethod/transportMethod/
// country, which AnnouncementRequestDTO/Address require — defaults are applied
// below and flagged for product validation, not discovered facts.
export async function orderDelivery(deliveryData: any): Promise<Delivery> {
  const [senderFirstName, ...senderRest] = (deliveryData.sender?.name || "").split(" ");
  const [recipientFirstName, ...recipientRest] = (deliveryData.recipient?.name || "").split(" ");

  const requestBody = {
    clientId: deliveryData.clientId,
    title: deliveryData.contains?.designation || "Colis",
    description: deliveryData.contains?.description,
    shipperFirstName: senderFirstName || "",
    shipperLastName: senderRest.join(" ") || "",
    shipperPhone: deliveryData.sender?.phone,
    recipientFirstName: recipientFirstName || "",
    recipientLastName: recipientRest.join(" ") || "",
    recipientPhone: deliveryData.recipient?.phone,
    // Not collected by the current form — defaults applied, confirm with product.
    amount: deliveryData.contains?.weight ? parseFloat(deliveryData.contains.weight) * 300 + 1500 : 1500,
    currency: "XAF",
    pricingMode: "FIXED_PRICE",
    paymentMethod: deliveryData.paymentMethod || "CASH",
    transportMethod: deliveryData.transportMethod || "bike",
    destinationRelayPointId: deliveryData.dropOffAt || undefined,
    pickupAddress: toAddressDTO(deliveryData.sender?.locatedAt, "PRIMARY"),
    deliveryAddress: toAddressDTO(deliveryData.recipient?.locatedAt, "PRIMARY"),
    packet: {
      designation: deliveryData.contains?.designation,
      description: deliveryData.contains?.description,
      weight: deliveryData.contains?.weight ? parseFloat(deliveryData.contains.weight) : undefined,
    },
  };

  const res = await apiClient.post("/api/announcements", requestBody);
  const a = res.data;
  // Map AnnouncementResponseDTO back onto the Delivery shape PaymentStepExpedition.tsx expects.
  return {
    id: a.id,
    status: (a.status as DeliveryStatus) ?? DeliveryStatus.PENDING,
    trackingCode: a.trackingCode ?? a.id,
    createdAt: a.createdAt,
    contains: {
      weight: a.packet?.weight,
      dimensions: "",
      description: a.packet?.description ?? a.description ?? "",
    },
    sender: {
      name: `${a.shipperFirstName ?? ""} ${a.shipperLastName ?? ""}`.trim(),
      phone: a.shipperPhone,
      locatedAt: a.pickupAddress?.address ?? deliveryData.sender?.locatedAt,
    },
    recipient: {
      name: `${a.recipientFirstName ?? ""} ${a.recipientLastName ?? ""}`.trim(),
      phone: a.recipientPhone,
      locatedAt: a.deliveryAddress?.address ?? deliveryData.recipient?.locatedAt,
    },
    clientId: a.clientId,
  };
}

// UC5: Select a relay point.
//
// TODO(core-connection): no real endpoint identified. The closest real action is
// setting `destinationRelayPointId` at announcement-creation time (AnnouncementRequestDTO),
// or an eventual PUT /api/announcements/{id} update — but there is no dedicated
// "/relay-point" sub-resource on the backend to PUT against after the fact. Not
// called by any current page (verified: no call site found), left on the mock.
export async function assignRelayPoint(
  deliveryId: string,
  relayPointId: string,
  type: "pickup" | "dropoff",
): Promise<Delivery> {
  const res = await apiFetch<ApiResponse<Delivery>>(
    `/api/deliveries/${deliveryId}/relay-point`,
    {
      method: "PUT",
      body: JSON.stringify({ relayPointId, type }),
    },
  );
  return unwrapData(res);
}

// UC8: Request a delivery (Livreur candidature) — POST /api/announcements/{id}/respond.
// The real endpoint returns the updated AnnouncementResponseDTO (201), not a
// DeliverRequest — the one call site (livreur/page.tsx:224) discards the return
// value, so a best-effort DeliverRequest shape is synthesized from the inputs.
export async function requestDelivery(
  deliveryId: string,
  deliverId: string,
): Promise<DeliverRequest> {
  await apiClient.post(`/api/announcements/${deliveryId}/respond`, {
    freelancerId: deliverId,
  });
  return {
    id: "",
    deliveryId,
    deliverId,
    status: RequestStatus.PENDING,
    createdAt: new Date().toISOString(),
  };
}

// UC6: Choose a deliverer (client assigns a candidate).
//
// TODO(core-connection): no real endpoint takes just a subscription/response id.
// The real action is POST /api/announcements/{announcementId}/assign with
// AssignFreelancerRequestDTO{responseId, clientId} — it needs the announcementId
// and clientId, which this function's signature (only `requestId` = subscriptionId)
// doesn't have. The one call site is client/page.tsx's handleAssignDeliveryPerson,
// which does have `selectedResponseAnnouncement` (announcementId) and `user.clientId`
// in scope — wiring this properly means passing those through, a page change the
// agreed plan said to avoid without checking first. Left on the mock pending that
// decision.
export async function acceptDeliverRequest(
  requestId: string,
): Promise<DeliverRequest> {
  const res = await apiFetch<ApiResponse<DeliverRequest>>(
    `/api/deliver-requests/${requestId}/accept`,
    {
      method: "PUT",
    },
  );
  return unwrapData(res);
}
