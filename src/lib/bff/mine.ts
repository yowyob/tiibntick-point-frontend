// Server-only: the signed-in owner's relay points, read from the Core (D-225).
//
// One Kernel space per owner: the Kernel organization is the owner's network (claim `oid` of the token), each relay point
// is a Kernel agency (claim `aid`). The Core answers `/mine` for the point of the token's `aid` (else the most recent) and
// `/mine/all` for every point of the owner. The manager space therefore reads the Core, never an in-memory store.
import { NextRequest, NextResponse } from "next/server";
import { CoreBackendError, coreFetch, forwardedAuth } from "@/lib/bff/coreBackend";
import { toRelayPoint, type GofpRelayPointDTO } from "@/lib/bff/relayPoints";
import type { RelayPoint } from "@/types/relayPoint";

const BASE = "/api/v1/gofp/relay-point-profiles";

const isNotFound = (e: unknown) => e instanceof CoreBackendError && e.status === 404;

/** Every relay point of the caller, most recent first ([] when none). */
export async function myRelayPoints(authorization: string | null): Promise<GofpRelayPointDTO[]> {
  try {
    return (await coreFetch<GofpRelayPointDTO[]>(`${BASE}/mine/all`, { authorization })) ?? [];
  } catch (e) {
    if (isNotFound(e)) return [];
    throw e;
  }
}

/** The caller's current relay point (the token's agency, else the most recent), or null. */
export async function currentRelayPoint(authorization: string | null): Promise<GofpRelayPointDTO | null> {
  try {
    return (await coreFetch<GofpRelayPointDTO>(`${BASE}/mine`, { authorization })) ?? null;
  } catch (e) {
    if (isNotFound(e)) return null;
    throw e;
  }
}

/**
 * The relay point `id` (profile id or core relay point id) when it belongs to the caller, else null: the check made
 * before any per-point read, on top of the Core's own owner check.
 */
export async function ownedRelayPoint(request: NextRequest, id: string): Promise<GofpRelayPointDTO | null> {
  const authorization = forwardedAuth(request);
  if (!authorization) return null;
  const all = await myRelayPoints(authorization);
  return all.find((p) => p.id === id || p.coreRelayPointId === id) ?? null;
}

/** The manager payload of the space: the owner's points (with address and occupancy) and which one is current. */
export async function managerSpace(authorization: string): Promise<{ relayPoints: RelayPoint[]; currentRelayPointId: string | null }> {
  const [all, current] = await Promise.all([myRelayPoints(authorization), currentRelayPoint(authorization)]);
  const relayPoints = await Promise.all(all.map((dto) => toRelayPoint(dto, authorization)));
  return { relayPoints, currentRelayPointId: current?.id ?? null };
}

/**
 * The guard of every "mine" route of the Core (fleet, announcements…): the caller is signed in, owns the relay point `id`,
 * and that point is the current one of the session (the Core answers for the token's agency). Otherwise the ready-made
 * refusal to return: 401, 403, or 409 NOT_CURRENT_POINT (the screen then offers to switch to that point).
 */
export async function currentOwnedPoint(
  request: NextRequest,
  id: string,
): Promise<{ authorization: string; point: GofpRelayPointDTO } | NextResponse> {
  const authorization = forwardedAuth(request);
  if (!authorization) return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
  const point = await ownedRelayPoint(request, id);
  if (!point) return NextResponse.json({ success: false, error: "Accès non autorisé" }, { status: 403 });
  const current = await currentRelayPoint(authorization);
  if (current?.id !== point.id) {
    return NextResponse.json(
      { success: false, code: "NOT_CURRENT_POINT", error: "Passez d'abord à ce point relais" },
      { status: 409 },
    );
  }
  return { authorization, point };
}

/** The announcements published by the caller (the Core answers for the token's user only). */
export async function myAnnouncements(authorization: string): Promise<Record<string, unknown>[]> {
  return (await coreFetch<Record<string, unknown>[]>("/api/announcements/mine", { authorization })) ?? [];
}

/**
 * The shipment (announcement) `announcementId` of the signed-in owner of the relay point `pointId`: the 401/403/404 to
 * return when it is not, else the caller's authorization and the announcement. The Core's own checks (owner of the
 * announcement) apply too; this one keeps the BFF from relaying a call on someone else's announcement at all.
 */
export async function ownedShipment(
  request: NextRequest,
  pointId: string,
  announcementId: string,
): Promise<{ authorization: string; announcement: Record<string, unknown> } | NextResponse> {
  const authorization = forwardedAuth(request);
  if (!authorization) return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
  const point = await ownedRelayPoint(request, pointId);
  if (!point) return NextResponse.json({ success: false, error: "Accès non autorisé" }, { status: 403 });
  const announcement = (await myAnnouncements(authorization)).find((a) => String(a.id) === announcementId);
  if (!announcement) return NextResponse.json({ success: false, error: "Envoi introuvable" }, { status: 404 });
  return { authorization, announcement };
}
