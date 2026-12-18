// ----- ./src/app/api/auth/login/mfa/confirm/route.ts -----
// BFF route: second step of the real login flow when the account has MFA
// enabled (see ../route.ts and RemindContexte.md). Takes the mfaToken
// returned by /api/auth/login plus the code the user received by email, and
// finalizes the login against the Kernel auth gateway.
import { NextRequest, NextResponse } from "next/server";
import { kernelAuthFetch, coreErrorResponse } from "@/lib/bff/coreBackend";
import { buildAuthResponse, type KernelLoginResult } from "@/lib/bff/kernelAuth";

export async function POST(req: NextRequest) {
  try {
    const { mfaToken, code } = await req.json();
    const result = await kernelAuthFetch<KernelLoginResult>("/api/v1/auth/login/mfa/confirm", {
      mfaToken,
      code,
    });
    const authResponse = await buildAuthResponse(result);
    return NextResponse.json(authResponse);
  } catch (error) {
    return coreErrorResponse(error);
  }
}
