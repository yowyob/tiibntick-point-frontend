/** Les vues de l'espace gestionnaire : le fragment d'adresse (#stock…) choisit la vue (voir app/rp-manager/page.tsx). */
export const MANAGER_VIEWS = ["stock", "unretrieved", "expected", "shipments", "fleet", "team", "hours", "pricing"] as const;
export type ManagerView = (typeof MANAGER_VIEWS)[number];

/**
 * Le routeur de Next change l'ancre avec `history.pushState`, qui ne déclenche PAS `hashchange` : sans cet évènement,
 * cliquer un onglet du menu changeait l'adresse mais pas la page affichée.
 */
export const VIEW_EVENT = "tnt-manager-view";
export function goToView(view: string | null, pathname: string, push: (url: string) => void) {
  const url = view ? `/rp-manager#${view}` : "/rp-manager";
  if (pathname === "/rp-manager") {
    history.pushState(null, "", url);
    window.dispatchEvent(new Event(VIEW_EVENT));
  } else {
    push(url);
  }
}

