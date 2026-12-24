"use client";

import { User as UserIcon } from "lucide-react";
import { useProfilePhoto } from "@/context/ProfilePhotoContext";
import { cn } from "@/lib/utils";

/** Pastille ronde de la personne connectée : sa photo si elle existe, l'icône par défaut sinon. */
export default function UserAvatar({ className = "size-10" }: { className?: string }) {
  const { url } = useProfilePhoto();
  return (
    <div className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent", className)}>
      {url
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={url} alt="" className="h-full w-full object-cover" />
        : <UserIcon className="h-1/2 w-1/2 text-white" aria-hidden="true" />}
    </div>
  );
}
