import { NextRequest, NextResponse } from "next/server";
import type { ProofOfDeliverySubmission } from "@/types/relayPoint";
import { coreFetch, coreFetchMultipart, forwardedAuth } from "@/lib/bff/coreBackend";

// Real backend, two steps:
// 1. POST /api/v1/media/evidence (tnt-media-core, EvidenceUploadController) —
//    multipart upload, returns a Kernel-issued fileId. This is shared infra
//    already built for incidents/disputes; no Core change needed to reuse it.
// 2. POST /api/v1/deliveries/{deliveryId}/proofs (GofpDeliveryProofController)
//    with {kind, fileId, note, capturedAt}.
// Per product decision (2026-11-12, see RemindContexte.md), `trackingNumber`
// here IS the real delivery UUID — there is no human tracking code in the Core.
interface EvidenceUploadResponse {
  fileId: string;
}

function base64ToBlob(base64: string, contentType: string): Blob {
  const raw = base64.includes(",") ? base64.slice(base64.indexOf(",") + 1) : base64;
  const bytes = Buffer.from(raw, "base64");
  return new Blob([bytes], { type: contentType });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as ProofOfDeliverySubmission;
    if (!body.trackingNumber || !body.submittedBy) {
      return NextResponse.json(
        { success: false, error: "Champs obligatoires manquants" },
        { status: 400 }
      );
    }
    if (!body.photoBase64 && !body.signature) {
      return NextResponse.json(
        { success: false, error: "Une photo ou une signature est requise" },
        { status: 400 }
      );
    }

    const authorization = forwardedAuth(request);
    const deliveryId = body.trackingNumber;
    const capturedAt = new Date().toISOString();

    if (body.photoBase64) {
      const form = new FormData();
      form.set("file", base64ToBlob(body.photoBase64, "image/jpeg"), "delivery-photo.jpg");
      form.set("documentType", "DELIVERY_PHOTO");
      const upload = await coreFetchMultipart<EvidenceUploadResponse>(
        "/api/v1/media/evidence",
        form,
        { authorization },
      );
      await coreFetch(`/api/v1/deliveries/${deliveryId}/proofs`, {
        method: "POST",
        authorization,
        body: JSON.stringify({ kind: "DELIVERY_PHOTO", fileId: upload.fileId, note: null, capturedAt }),
      });
    }

    if (body.signature) {
      const form = new FormData();
      form.set("file", base64ToBlob(body.signature, "image/png"), "signature.png");
      form.set("documentType", "SIGNATURE");
      const upload = await coreFetchMultipart<EvidenceUploadResponse>(
        "/api/v1/media/evidence",
        form,
        { authorization },
      );
      await coreFetch(`/api/v1/deliveries/${deliveryId}/proofs`, {
        method: "POST",
        authorization,
        body: JSON.stringify({ kind: "SIGNATURE", fileId: upload.fileId, note: null, capturedAt }),
      });
    }

    return NextResponse.json({ success: true, data: { success: true } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Données invalides";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
