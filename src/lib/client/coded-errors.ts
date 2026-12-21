import { errorText } from "@/lib/client/errors";

/**
 * Le Core répond ses refus avec un `code` stable (VEHICLE_STATE, DRIVER_NOT_ELIGIBLE…). S'il existe une phrase traduite
 * `${prefix}.${code}`, on la montre ; sinon le message du serveur ; sinon `fallback`.
 */
export function codedErrorText(err: unknown, t: (key: string) => string, prefix: string, fallback: string): string {
  const code = (err as { response?: { data?: { code?: unknown } } })?.response?.data?.code;
  if (typeof code === "string") {
    const key = `${prefix}.${code}`;
    const text = t(key);
    if (text && text !== key) return text;
  }
  return errorText(err, fallback);
}
