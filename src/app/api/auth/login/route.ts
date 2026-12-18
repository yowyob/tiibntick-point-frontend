// ----- ./src/app/api/auth/login/route.ts -----
// BFF route: the real login flow against the Kernel auth gateway
// (tnt-platform-gateway-core, /api/v1/auth/**), NOT a simple pass-through to
// GOFP's own POST /api/auth/login (which doesn't handle the multi-tenant/MFA
// flow the real Kernel requires — see RemindContexte.md "Découverte critique").
//
// Flow: discover-contexts (principal+password) -> select-context. If the
// account has no MFA, select-context already returns the final tokens. If it
// does, this route returns { mfaRequired: true, mfaToken, channel } so the
// frontend can prompt for the emailed code and call
// /api/auth/login/mfa/confirm next.
//
// TODO (produit, non résolu) : discover-contexts peut renvoyer plusieurs
// contexts (comptes multi-tenant/multi-organisation) — on prend le premier
// pour l'instant, aucun compte de test n'en a eu plus d'un à ce jour.
import { NextRequest, NextResponse } from "next/server";
import { kernelAuthFetch, coreErrorResponse } from "@/lib/bff/coreBackend";
import { buildAuthResponse, type KernelLoginResult } from "@/lib/bff/kernelAuth";

interface DiscoverContextsResult {
  selectionToken: string;
  contexts: Array<{ contextId: string; tenantId: string; userId: string; actorId: string }>;
}

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();

    const discovered = await kernelAuthFetch<DiscoverContextsResult>(
      "/api/v1/auth/discover-contexts",
      { principal: email, password },
    );
    const context = discovered.contexts[0];
    if (!context) {
      return NextResponse.json({ message: "Aucun contexte disponible pour ce compte" }, { status: 401 });
    }

    const selected = await kernelAuthFetch<KernelLoginResult | { nextStep: "CONFIRM_MFA"; mfaToken: string; channel: string }>(
      "/api/v1/auth/select-context",
      { selectionToken: discovered.selectionToken, contextId: context.contextId },
    );

    if ("nextStep" in selected && selected.nextStep === "CONFIRM_MFA") {
      return NextResponse.json({ mfaRequired: true, mfaToken: selected.mfaToken, channel: selected.channel });
    }

    const authResponse = await buildAuthResponse(selected as KernelLoginResult);
    return NextResponse.json({ mfaRequired: false, ...authResponse });
  } catch (error) {
    return coreErrorResponse(error);
  }
}
