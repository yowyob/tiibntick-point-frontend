"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { fetchMyPhotoBlob } from "@/services/profilePhotoService";

interface ProfilePhotoValue {
  /** Adresse locale (blob:) de l'image, ou null quand la personne n'a pas de photo. */
  url: string | null;
  loading: boolean;
  refresh: () => Promise<void>;
}

const Ctx = createContext<ProfilePhotoValue>({ url: null, loading: false, refresh: async () => {} });

/** La photo du compte, chargée une fois pour toute l'application (barre du haut et page du compte). */
export function ProfilePhotoProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const current = useRef<string | null>(null);

  const show = useCallback((blob: Blob | null) => {
    if (current.current) URL.revokeObjectURL(current.current);
    current.current = blob ? URL.createObjectURL(blob) : null;
    setUrl(current.current);
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) { show(null); return; }
    setLoading(true);
    try { show(await fetchMyPhotoBlob()); }
    catch { show(null); /* le Kernel peut être injoignable : on garde l'icône par défaut */ }
    finally { setLoading(false); }
  }, [userId, show]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => () => { if (current.current) URL.revokeObjectURL(current.current); }, []);

  const value = useMemo(() => ({ url, loading, refresh }), [url, loading, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useProfilePhoto = () => useContext(Ctx);
