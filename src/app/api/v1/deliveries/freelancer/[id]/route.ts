// ----- ./src/app/api/v1/deliveries/freelancer/[id]/route.ts -----
// BFF route: proxies to the Core Backend's GET /api/v1/deliveries/freelancer/{id}
// (deliveries currently assigned to a freelancer, GofpDeliveryController).
// DeliveryResponseDTO has no pickup/delivery address (only announcementId +
// enriched freelancer/announcement title fields), so each delivery is enriched
// with its parent announcement's addresses via a second call. This is an N+1
// pattern — fine for a freelancer's small active list, revisit if it needs
// pagination at scale.
import { NextRequest, NextResponse } from "next/server";
import { coreFetch, forwardedAuth, coreErrorResponse } from "@/lib/bff/coreBackend";
import { fromAddressDTO } from "@/lib/addressMapping";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const authorization = forwardedAuth(req);
    const deliveries = await coreFetch<any[]>(
      `/api/v1/deliveries/freelancer/${params.id}`,
      { authorization },
    );
    const enriched = await Promise.all(
      (deliveries ?? []).map(async (d) => {
        let pickupAddress, deliveryAddress;
        try {
          const ann = await coreFetch<any>(
            `/api/announcements/${d.announcementId}`,
            { authorization },
          );
          pickupAddress = fromAddressDTO(ann?.pickupAddress);
          deliveryAddress = fromAddressDTO(ann?.deliveryAddress);
        } catch {
          // announcement lookup failed — list item still shown without route info
        }
        return {
          id: d.id,
          title: d.announcementTitle || "Colis",
          status: d.status,
          pickupAddress,
          deliveryAddress,
        };
      }),
    );
    return NextResponse.json(enriched);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
