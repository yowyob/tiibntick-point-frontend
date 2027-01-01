/**
 * Découpe l'adresse d'un lieu (cartographie Yowyob : « Yao'Ba, Rue 1.884, Nlongkak, Yaoundé I, Communauté urbaine de
 * Yaoundé, Mfoundi, Centre, Cameroun », ou court : « Carrefour Bastos, yaoundé ») en ville, quartier, région et pays,
 * pour préremplir un formulaire. Au mieux : ce qui n'est pas reconnu reste absent, jamais deviné.
 */
export interface AddressParts { city?: string; quarter?: string; region?: string; country?: string }

const COUNTRIES = new Set(["cameroun", "cameroon"]);
const URBAN = /^(?:communaut[ée] urbaine|commune|ville)\s+(?:de la |de l'|de |du |d')\s*(.+)$/i;
const capital = (s: string) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

export function parseAddress(address: string | null | undefined): AddressParts {
  const parts = (address ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const out: AddressParts = {};
  if (parts.length === 0) return out;
  if (COUNTRIES.has(parts[parts.length - 1].toLowerCase())) {
    out.country = capital(parts.pop() as string);
    // « …, Mfoundi, Centre, Cameroun » : la région précède le pays, quand la liste est assez détaillée.
    if (parts.length >= 3) out.region = parts[parts.length - 1];
  }
  const at = parts.findIndex((p) => URBAN.test(p));
  if (at >= 0) {
    out.city = capital((parts[at].match(URBAN) as RegExpMatchArray)[1].trim());
    // Le quartier est le dernier nom avant l'arrondissement (« Yaoundé I »), qui commence par le nom de la ville.
    const before = parts.slice(0, at);
    const district = before.length && before[before.length - 1].toLowerCase().startsWith(out.city.toLowerCase()) ? before.pop() : undefined;
    const quarter = district !== undefined ? before[before.length - 1] : undefined;
    if (quarter && !/^(rue|route|avenue|boulevard|carrefour)\b/i.test(quarter)) out.quarter = quarter;
  } else if (parts.length >= 2 || (out.country && parts.length === 1)) {
    out.city = capital(parts[parts.length - 1]);
  }
  return out;
}

/** Ce qui doit entrer dans le formulaire : une valeur n'en remplace une autre que si la case est vide ou porte l'ancienne valeur automatique. */
export function fillFrom(current: Record<string, string>, auto: Record<string, string>, next: Record<string, string | undefined>): { values: Record<string, string>; auto: Record<string, string> } {
  const values: Record<string, string> = {};
  const nextAuto = { ...auto };
  for (const [key, value] of Object.entries(next)) {
    if (!value) continue;
    const typedByPerson = (current[key] ?? "").trim() !== "" && current[key] !== auto[key];
    if (typedByPerson) continue;
    values[key] = value;
    nextAuto[key] = value;
  }
  return { values, auto: nextAuto };
}
