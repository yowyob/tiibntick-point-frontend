"use client";

import { AnimatePresence } from "framer-motion";
import { SearchX } from "lucide-react";
import type { RelayPointSearchResult } from "@/types/relayPoint";
import { EmptyState } from "@/components/ui/layout";
import { useT } from "@/context/I18nContext";
import RelayPointCard from "./RelayPointCard";

interface RelayPointListProps {
  points: RelayPointSearchResult[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Liste seule, sans carte à côté : les fiches se répartissent en colonnes pour remplir la largeur. */
  wide?: boolean;
}

export default function RelayPointList({ points, selectedId, onSelect, wide }: RelayPointListProps) {
  const t = useT();
  if (points.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-panel">
        <EmptyState icon={<SearchX size={20} aria-hidden />} title={t("relay.none.title")}>{t("relay.none.text")}</EmptyState>
      </div>
    );
  }
  return (
    <div className={wide ? "grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" : "space-y-3"}>
      <AnimatePresence initial={false} mode="popLayout">
        {points.map((point) => (
          <RelayPointCard key={point.id} point={point} selected={selectedId === point.id} onSelect={onSelect} />
        ))}
      </AnimatePresence>
    </div>
  );
}
