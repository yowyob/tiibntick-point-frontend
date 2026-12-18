"use client";
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  ReactNode,
} from "react";

export interface User {
  token: string;
  id: string;
  lastName: string;
  firstName: string;
  email: string;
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
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const login = (userData: User) => {
    setUser(userData);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("tiibntick_user", JSON.stringify(userData));
    }
  };

  const logout = () => {
    const ending = user;
    setUser(null);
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
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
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
      refreshUser: async () => {},
    } as AuthContextType;
  }
  return context;
};
