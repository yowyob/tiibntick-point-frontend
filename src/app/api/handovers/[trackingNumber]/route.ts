import { NextResponse } from "next/server";
import { getHandoverEvents } from "@/lib/relayData";

// Still mock — NOT a simple reconnect. RelayDepositController has no "get by
// packetId/trackingNumber" endpoint (only by relayPointId or by clientId),
// and RelayDeposit has no event timeline at all (just createdAt/retrievedAt
// on one row) — a real version of this route needs either a new GOFP
// endpoint or a redesign of what "handover history" means here. See
// RemindContexte.md "Cartographie complète GOFP".

export async function GET(
  _request: Request,
  { params }: { params: { trackingNumber: string } }
) {
  const events = getHandoverEvents(params.trackingNumber);
  return NextResponse.json({ success: true, data: events });
}
