/** Les vues de l'espace gestionnaire : le fragment d'adresse (#stock…) choisit la vue (voir app/rp-manager/page.tsx). */
export const MANAGER_VIEWS = ["stock", "unretrieved", "expected", "shipments", "fleet", "team", "hours", "pricing"] as const;
export type ManagerView = (typeof MANAGER_VIEWS)[number];
