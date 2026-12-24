import apiClient from "@/lib/axios";

/**
 * Boîte de notifications du compte, lue pour la personne connectée (textes déjà dans la langue du compte).
 *   GET  /api/me/inbox/mine?page&size   { items, unread, page, size }
 *   POST /api/me/inbox/{id}/read
 *   POST /api/me/inbox/read-all
 * 401/403/404/503 : la boîte n'est pas disponible, l'écran le dit sans erreur bruyante.
 */
const BASE = "/api/me/inbox";

export interface InboxItem {
  id: string;
  type?: string;
  title: string;
  message: string;
  linkKind?: string;
  linkId?: string;
  createdAt?: string;
  read: boolean;
}

export interface Inbox {
  items: InboxItem[];
  unread: number;
  available: boolean;
}

export function toInboxItem(raw: any): InboxItem {
  return {
    id: String(raw?.id ?? ""),
    type: raw?.type ?? undefined,
    title: String(raw?.title ?? ""),
    message: String(raw?.message ?? ""),
    linkKind: raw?.linkKind ?? undefined,
    linkId: raw?.linkId ? String(raw.linkId) : undefined,
    createdAt: raw?.createdAt ?? undefined,
    read: !!raw?.readAt,
  };
}

export async function fetchInbox(page = 0, size = 30): Promise<Inbox> {
  try {
    const res = await apiClient.get(`${BASE}/mine`, { params: { page, size } });
    const d = res.data ?? {};
    const items = (Array.isArray(d.items) ? d.items : []).map(toInboxItem).filter((n: InboxItem) => n.id);
    return { items, unread: Number(d.unread ?? items.filter((n: InboxItem) => !n.read).length), available: true };
  } catch (e: any) {
    const s = e?.response?.status;
    if (s === 503 || s === 502 || s === 401 || s === 403 || s === 404) return { items: [], unread: 0, available: false };
    throw e;
  }
}

export async function markRead(id: string): Promise<void> {
  await apiClient.post(`${BASE}/${encodeURIComponent(id)}/read`);
}

export async function markAllRead(): Promise<void> {
  await apiClient.post(`${BASE}/read-all`);
}
