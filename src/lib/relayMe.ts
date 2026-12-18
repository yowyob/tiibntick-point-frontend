import axios from "@/lib/axios";

export type RelayMe = { success: true; data: any } | { success: false };

/**
 * Le gestionnaire connecté à l'espace point relais : par le cookie de l'ancienne connexion, ou par la session Yowyob
 * (l'intercepteur axios ajoute le jeton, renouvelé si besoin). Ne lève jamais : « non connecté » est un résultat.
 */
export async function fetchRelayMe(): Promise<RelayMe> {
  try {
    const res = await axios.get("/api/relay-auth/me", { validateStatus: () => true });
    return res.data?.success ? { success: true, data: res.data.data } : { success: false };
  } catch {
    return { success: false };
  }
}
