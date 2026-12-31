/**
 * Les images du Core (points relais) arrivent comme des chemins : `uploads/images/point_<uuid>.jpg`. Le navigateur ne peut pas
 * les charger tels quels (le Core n'est joignable que par le serveur de cette application) : elles passent par
 * `/api/files/images/<nom>`, qui les relaie. Une adresse complète est gardée telle quelle.
 */
export const PICTURE_NAME = /^[A-Za-z0-9_-]{1,64}\.(jpg|png|webp)$/;

/** Au plus six images par point relais, devanture et intérieur compris (D-403). */
export const MAX_PICTURES = 6;

export function pictureName(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  const name = path.split(/[?#]/)[0].split("/").pop() ?? "";
  return PICTURE_NAME.test(name) ? name : undefined;
}

export function pictureSrc(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  if (/^https?:\/\//i.test(path)) return path;
  const name = pictureName(path);
  return name ? `/api/files/images/${name}` : undefined;
}
