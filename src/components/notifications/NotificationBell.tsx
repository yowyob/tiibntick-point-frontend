"use client";

import { Bell, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/context/I18nContext";
import { announceNewNotifications, createSeenTracker, nextPollDelay } from "@/lib/inboxEvents";
import { cn } from "@/lib/utils";
import { fetchInbox, markAllRead, markRead, type InboxItem } from "@/services/inboxService";

/**
 * Cloche des notifications (barre du haut) : pastille avec le nombre de non lues, panneau avec la liste.
 * La boîte est celle de la personne connectée, lue côté Core par son jeton ; les textes sont dans la langue du compte.
 */
export function NotificationBell({ className }: { className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<InboxItem[]>([]);
  const [available, setAvailable] = useState(true);
  const [unread, setUnread] = useState(0);
  const failures = useRef(0);
  const seen = useRef(createSeenTracker());

  const load = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    try {
      const r = await fetchInbox();
      setItems(r.items);
      setUnread(r.unread);
      announceNewNotifications(seen.current.fresh(r.items));
      setAvailable(r.available);
      failures.current = 0;
      return true;
    } catch {
      setAvailable(false);
      failures.current += 1;
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (open) void load(); }, [open, load]);

  // Pastille à jour sans ouvrir la cloche : relève au montage puis chaque minute (délai croissant tant que le Core
  // échoue), arrêtée quand l'onglet est caché et reprise à son retour.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const schedule = () => {
      if (stopped) return;
      timer = setTimeout(async () => {
        if (!document.hidden) await load();
        schedule();
      }, nextPollDelay(failures.current));
    };
    void load().then(schedule);
    const onVisible = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const readOne = async (n: InboxItem) => {
    if (n.read) return;
    setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    setUnread((u) => Math.max(0, u - 1));
    try { await markRead(n.id); } catch { void load(); }
  };
  const readAll = async () => {
    setItems((prev) => prev.map((x) => ({ ...x, read: true })));
    setUnread(0);
    try { await markAllRead(); } catch { void load(); }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread > 0 ? `${t("notifications.title")} (${unread})` : t("notifications.title")}
          className={cn("relative inline-flex size-9 items-center justify-center rounded-md text-mute outline-none transition-colors hover:bg-sunken hover:text-ink focus-visible:ring-2 focus-visible:ring-accent", className)}
        >
          <Bell className="size-5" aria-hidden />
          {unread > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-accent" aria-hidden />}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-hair px-4 py-3">
          <span className="text-sm font-semibold">{t("notifications.title")}</span>
          {unread > 0 && <button type="button" onClick={readAll} className="text-xs text-accent-strong hover:underline">{t("notifications.read_all")}</button>}
        </div>
        <div className="max-h-80 overflow-y-auto" aria-live="polite">
          {loading && items.length === 0 ? (
            <div className="flex justify-center py-8" role="status"><Loader2 className="size-5 animate-spin text-accent-strong" aria-label={t("notifications.loading")} /></div>
          ) : !available ? (
            <p className="px-4 py-6 text-center text-sm text-mute">{t("notifications.unavailable")}</p>
          ) : items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-mute">{t("notifications.none")}</p>
          ) : (
            items.slice(0, 30).map((n) => (
              <button type="button" key={n.id} onClick={() => readOne(n)} className={cn("block w-full border-b border-hair px-4 py-3 text-left last:border-0 hover:bg-sunken", !n.read && "bg-accent-soft")}>
                {n.title && <p className="break-words text-sm font-semibold text-ink">{n.title}</p>}
                <p className="break-words text-sm text-ink/90">{n.message || t("notifications.fallback")}</p>
                {n.createdAt && <p className="mt-1 text-[10px] text-mute">{new Date(n.createdAt).toLocaleString()}</p>}
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
