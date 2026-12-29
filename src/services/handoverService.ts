import { apiFetch, unwrapData } from "@/services/packageService";
import type {
  ApiResponse,
  DepositRequest,
  PickupRequest,
  RelayParcelEntry,
  HandoverEvent,
  DeliveryTrackingSession,
  ProofOfDeliverySubmission,
} from "@/types/relayPoint";

// ---------------------------------------------------------------------------
// Status (2026-11-12, see RemindContexte.md):
//
// - depositParcel: REAL, via ../../app/api/handovers/deposit/route.ts.
//   `PATCH /api/v1/deliveries/{id}/status` (status=DELIVERED + relayPointId)
//   creates the RelayDeposit automatically. Per product decision, `trackingNumber`
//   here IS the real delivery UUID (what a QR code should encode) — the Core
//   has no human-readable tracking code to resolve otherwise. clientId (required
//   by the status DTO, not known to the driver) is resolved server-side:
//   delivery -> announcement -> clientId.
// - pickupParcel: REAL, via ../../app/api/handovers/pickup/route.ts. Looks up
//   the RelayDeposit by relayPointId + matching packetId (== trackingNumber),
//   then `PATCH /api/relay-deposits/{id}/retrieve` with `{ otpCode }` in the body.
// - submitProofOfDelivery: REAL, via ../../app/api/proof-of-delivery/route.ts.
//   Uploads photoBase64/signature to `POST /api/v1/media/evidence`
//   (tnt-media-core, shared infra, no Core change needed) to get a fileId,
//   then `POST /api/v1/deliveries/{deliveryId}/proofs`. trackingNumber == deliveryId,
//   same convention as above.
// - getHandoverHistory: STILL MOCK. No endpoint returns a per-parcel event
//   history (RelayDeposit has only createdAt/retrievedAt, no timeline), and no
//   lookup-by-trackingNumber exists (only by-relay-point or by-client).
// - activateDeliveryTracking / getTrackingByToken / updateTrackingPosition:
//   STILL MOCK. Real tracking exists (`GET /api/v1/deliveries/tracking/{announcement|
//   delivery-need}/{id}` + SSE variants, DeliveryTrackingDTO) but is keyed by
//   announcementId/deliveryNeedId, not a public "share token", and there is no
//   client-callable endpoint to PATCH a position (that comes from the
//   freelancer's own GPS ping). Different shape, not a drop-in replacement.
// - relayOwnerLogin: STILL MOCK, and shouldn't be built as-is — login is
//   unified and email-based (Yowyob One ID; AuthRequestDTO has no
//   phone field). There is no phone+password login endpoint; switching this
//   means changing the rp-manager login form, a separate product decision
//   (see RemindContexte.md "relay-auth/** — pas besoin d'un flow séparé").
// ---------------------------------------------------------------------------

export async function depositParcel(
  data: DepositRequest
): Promise<RelayParcelEntry> {
  const res = await apiFetch<ApiResponse<RelayParcelEntry>>(
    "/api/handovers/deposit",
    { method: "POST", body: JSON.stringify(data) }
  );
  return unwrapData(res);
}

export async function pickupParcel(
  data: PickupRequest
): Promise<RelayParcelEntry> {
  const res = await apiFetch<ApiResponse<RelayParcelEntry>>(
    "/api/handovers/pickup",
    { method: "POST", body: JSON.stringify(data) }
  );
  return unwrapData(res);
}

export async function getHandoverHistory(
  trackingNumber: string
): Promise<HandoverEvent[]> {
  const res = await apiFetch<ApiResponse<HandoverEvent[]>>(
    `/api/handovers/${encodeURIComponent(trackingNumber)}`
  );
  return unwrapData(res);
}

export async function activateDeliveryTracking(data: {
  trackingNumber: string;
  driverLatitude: number;
  driverLongitude: number;
}): Promise<DeliveryTrackingSession> {
  const res = await apiFetch<ApiResponse<DeliveryTrackingSession>>(
    "/api/tracking/activate",
    { method: "POST", body: JSON.stringify(data) }
  );
  return unwrapData(res);
}

export async function getTrackingByToken(
  shareToken: string
): Promise<DeliveryTrackingSession> {
  const res = await apiFetch<ApiResponse<DeliveryTrackingSession>>(
    `/api/tracking/${shareToken}`
  );
  return unwrapData(res);
}

export async function updateTrackingPosition(
  shareToken: string,
  latitude: number,
  longitude: number
): Promise<DeliveryTrackingSession> {
  const res = await apiFetch<ApiResponse<DeliveryTrackingSession>>(
    `/api/tracking/${shareToken}`,
    {
      method: "PATCH",
      body: JSON.stringify({ latitude, longitude }),
    }
  );
  return unwrapData(res);
}

export async function submitProofOfDelivery(
  data: ProofOfDeliverySubmission
): Promise<{ success: boolean }> {
  const res = await apiFetch<ApiResponse<{ success: boolean }>>(
    "/api/proof-of-delivery",
    { method: "POST", body: JSON.stringify(data) }
  );
  return unwrapData(res);
}

export async function relayOwnerLogin(phone: string, password: string) {
  const res = await apiFetch<
    ApiResponse<{ fullName: string; managedRelayPointIds: string[] }>
  >("/api/relay-auth/login", {
    method: "POST",
    body: JSON.stringify({ phone, password }),
  });
  return unwrapData(res);
}
