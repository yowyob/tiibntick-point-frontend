/**
 * Ce qu'on montre de la personne connectée. Un compte Kernel a toujours un identifiant (`username`) et deux adresses :
 * l'adresse de connexion (@yowyob, qui ne reçoit pas encore de courrier) et l'adresse de secours (`recoveryEmail`, la
 * vraie boîte). Le Core, lui, remplit par défaut un compte sans adresse connue avec `user+<id>@gofp.provisioned` : une
 * valeur technique qui ne doit jamais s'afficher.
 */
export const PLACEHOLDER_EMAIL_SUFFIX = "@gofp.provisioned";

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** L'adresse technique d'un compte provisionné sans boîte connue (jamais à montrer ni à utiliser). */
export const isPlaceholderEmail = (email: unknown): boolean => text(email).toLowerCase().endsWith(PLACEHOLDER_EMAIL_SUFFIX);

/** Une adresse à montrer : vide si c'est l'adresse technique du Core. */
export const realEmail = (email: unknown): string => (isPlaceholderEmail(email) ? "" : text(email));

type Named = { firstName?: string | null; lastName?: string | null; username?: string | null; email?: string | null };

/** Nom complet, sinon identifiant du compte, sinon la partie locale d'une vraie adresse ; jamais l'adresse technique. */
export function displayName(user: Named | null | undefined): string {
  if (!user) return "";
  const full = [text(user.firstName), text(user.lastName)].filter(Boolean).join(" ");
  if (full) return full;
  const username = text(user.username);
  if (username && !isPlaceholderEmail(username)) return username;
  const email = realEmail(user.email);
  return email ? email.split("@")[0] : "";
}

/** Sous le nom : l'identifiant du compte (`@nom`) quand il diffère du nom montré, sinon la vraie adresse, sinon rien. */
export function displaySubline(user: Named | null | undefined): string {
  if (!user) return "";
  const username = text(user.username);
  if (username && !isPlaceholderEmail(username) && username !== displayName(user)) return `@${username}`;
  const email = realEmail(user.email);
  return email && email.split("@")[0] !== displayName(user) ? email : "";
}

/** « Prénom Nom » découpé d'un identifiant ou d'un nom complet, à défaut de prénom et nom séparés. */
export function splitName(full: unknown): { firstName: string; lastName: string } {
  const parts = text(full).split(/\s+/).filter(Boolean);
  return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") };
}
