"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/context/AuthContext";
import { accountFromRefusal, clearAccount, loadAccount, readRefusal, REFUSAL_EVENT, saveAccount, type MyAccount, type Refusal } from "@/lib/account";
import { getMyAccount } from "@/services/accountService";

/**
 * Statut de la personne : sanction, identité vérifiée. Lu au démarrage de session, relu quand le Core refuse une action
 * pour ce motif. Hors ligne ou en panne : le dernier statut connu reste affiché, daté (lecture seule).
 */
interface AccountContextType {
  account: MyAccount | null;
  /** `true` quand le statut affiché vient du dernier enregistrement et non d'une lecture à l'instant. */
  stale: boolean;
  /** Première lecture en cours (rien à montrer encore). */
  loading: boolean;
  /** La dernière lecture a échoué et aucun statut connu n'est gardé. */
  error: unknown;
  /** Dernier refus du Core reçu (compte ou identité), à expliquer à la personne. */
  refusal: Refusal | null;
  dismissRefusal: () => void;
  refresh: () => Promise<void>;
}

const AccountContext = createContext<AccountContextType>({
  account: null, stale: false, loading: false, error: undefined, refusal: null, dismissRefusal: () => {}, refresh: async () => {},
});

export function AccountProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [account, setAccount] = useState<MyAccount | null>(null);
  const [stale, setStale] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(undefined);

  const refresh = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const fresh = await getMyAccount();
      saveAccount(fresh);
      setAccount(fresh);
      setStale(false);
      setError(undefined);
    } catch (e) {
      // Un compte banni ou suspendu se voit refuser même la lecture de son statut : le refus dit déjà tout (il est appliqué par
      // l'écoute du refus ci-dessous), ce n'est ni une panne ni hors ligne.
      if (readRefusal(e)?.kind !== "ACCOUNT") {
        const known = loadAccount(userId);
        if (known) {
          setAccount(known);
          setStale(true);
        } else {
          setError(e);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  // Écoute posée avant la première lecture : un refus ne doit jamais passer entre les deux.
  useEffect(() => {
    const onRefusal = (e: Event) => {
      const r = (e as CustomEvent<Refusal>).detail;
      if (r.kind === "ACCOUNT") {
        // Le refus porte le statut, le motif et la fin : on l'applique sans relire. Relire ici bouclerait : la lecture du
        // statut d'un compte banni est elle-même refusée, ce qui émettrait un nouveau refus.
        if (userId) setAccount((prev) => accountFromRefusal(r, prev, userId));
        setStale(false);
      } else {
        setRefusal(r);
      }
    };
    window.addEventListener(REFUSAL_EVENT, onRefusal);
    return () => window.removeEventListener(REFUSAL_EVENT, onRefusal);
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setAccount(null);
      setStale(false);
      setRefusal(null);
      setError(undefined);
      clearAccount();
      return;
    }
    const known = loadAccount(userId);
    if (known) setAccount(known);
    void refresh();
  }, [userId, refresh]);


  // Une sanction se lève sans que la page le sache : au retour sur l'onglet, un compte sanctionné relit son statut.
  const sanctioned = account !== null && account.status !== "ACTIVE";
  useEffect(() => {
    if (!sanctioned) return;
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [sanctioned, refresh]);

  const value = useMemo(
    () => ({ account, stale, loading, error, refusal, dismissRefusal: () => setRefusal(null), refresh }),
    [account, stale, loading, error, refusal, refresh],
  );
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export const useAccount = () => useContext(AccountContext);
