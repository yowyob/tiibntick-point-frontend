"use client";
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  ReactNode,
} from "react";
import { SWITCH_ACCOUNT_URL } from "@/lib/ssoClient";

export interface User {
  token: string;
  id: string;
  lastName: string;
  firstName: string;
  email: string;
  /** Identifiant du compte Kernel : montré à défaut de nom. */
  username?: string;
  phone: string;
  userType: "ADMIN" | "CLIENT" | "LIVREUR";
  isActive: boolean;
  clientId?: string;
  deliveryPersonId?: string;
  rating?: number;
  totalDeliveries?: number;
  nationalId?: string;
  password?: string;
  memberSince?: string;
  street?: string;
  city?: string;
  commercialName?: string;
  /** Session ouverte par Yowyob One ID (SSO) : elle se renouvelle et se révoque auprès du Kernel. */
  via?: "sso";
  refreshToken?: string;
  expiresInSeconds?: number;
  tenantId?: string;
  organizationId?: string;
  /** Agence de la session choisie sur Yowyob (absente : toute l'organisation). */
  agencyId?: string;
}

export const USER_STORAGE_KEY = "tiibntick_user";
/** Émis quand le jeton est renouvelé hors de React (intercepteur axios) : le contexte relit alors le stockage. */
export const SESSION_UPDATED_EVENT = "tnt:session-updated";

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (userData: User) => void;
  logout: () => void;
  /** Quitte ce compte et rouvre Yowyob One ID sur le choix des comptes (sans fermer la session du portail). */
  switchAccount: () => void;
  refreshUser: () => Promise<void>;
}

import { setCacheScope } from "@/lib/client/query-cache";
import { purgeSnapshots } from "@/lib/client/offline-snapshots";

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Le cache des lectures est propre à la personne et à l'espace : tout changement (connexion, déconnexion, changement
  // d'organisation) le vide, jamais de donnée d'une session servie à une autre.
  useEffect(() => {
    setCacheScope(user ? [user.id, user.tenantId, user.organizationId, user.agencyId].join(":") : "");
  }, [user]);

  const login = (userData: User) => {
    setUser(userData);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("tiibntick_user", JSON.stringify(userData));
    }
  };

  const logout = () => {
    const ending = user;
    setUser(null);
    void purgeSnapshots(); // les copies locales des lectures ne survivent pas à la session
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("tiibntick_user");
    }
    if (ending?.via !== "sso") {
      window.location.href = "/";
      return;
    }
    // Session SSO : révocation au Kernel puis fermeture de la session Yowyob One ID (sans cela, « Connexion »
    // reconnecterait la personne en silence). Meilleur effort : la sortie locale a déjà eu lieu.
    fetch("/api/auth/sso/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ending.token}` },
      body: JSON.stringify({ refreshToken: ending.refreshToken }),
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((data) => {
        window.location.href = typeof data?.redirect === "string" ? data.redirect : "/";
      });
  };

  /**
   * « Changer de compte » : révoque la session au Kernel, efface la session locale puis renvoie vers One ID avec
   * `prompt=login` ; le portail propose alors les comptes déjà utilisés sur l'appareil. Contrairement à la déconnexion,
   * la session du portail N'est PAS fermée (c'est ce qui permet de retrouver ses autres comptes). Hors SSO, il n'y a pas
   * de portail : c'est une simple déconnexion.
   */
  const switchAccount = () => {
    if (user?.via !== "sso") {
      logout();
      return;
    }
    const ending = user;
    const revocation = fetch("/api/auth/sso/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ending.token}` },
      // La route révoque au Kernel et rend l'adresse de fermeture du portail : on ne la suit PAS ici.
      body: JSON.stringify({ refreshToken: ending.refreshToken }),
      cache: "no-store",
    }).catch(() => undefined);
    const bounded = Promise.race([revocation, new Promise<void>((r) => setTimeout(r, 3000))]);
    setUser(null);
    void purgeSnapshots();
    window.localStorage.removeItem("tiibntick_user");
    void bounded.then(() => {
      window.location.href = SWITCH_ACCOUNT_URL;
    });
  };

  const refreshUser = async () => {
    if (typeof window !== "undefined") {
      const storedUser = window.localStorage.getItem("tiibntick_user");
      if (storedUser) {
        try {
          setUser(JSON.parse(storedUser));
        } catch {
          setUser(null);
          window.localStorage.removeItem("tiibntick_user");
        }
      }
      setLoading(false);
    }
  };

  React.useEffect(() => {
    refreshUser();
    // Jeton renouvelé par l'intercepteur axios, ou session changée dans un autre onglet.
    const reread = () => void refreshUser();
    window.addEventListener(SESSION_UPDATED_EVENT, reread);
    window.addEventListener("storage", reread);
    return () => {
      window.removeEventListener(SESSION_UPDATED_EVENT, reread);
      window.removeEventListener("storage", reread);
    };
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, switchAccount, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    return {
      user: null,
      loading: false,
      login: () => {},
      logout: () => {},
      switchAccount: () => {},
      refreshUser: async () => {},
    } as AuthContextType;
  }
  return context;
};
