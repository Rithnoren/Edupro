"use client";

import Link from "next/link";
import { Building2, ChevronDown, LogOut, UserCircle } from "lucide-react";
import { useEffect, useRef } from "react";

export default function AccountMenu({ email, role, canSwitchContext = false }: { email: string; role: string; canSwitchContext?: boolean }) {
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) {
        menu.current?.removeAttribute("open");
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  return (
    <details ref={menu} className="relative min-w-0" onKeyDown={(event) => {
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    }}>
      <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md p-1 text-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="max-w-32 truncate text-xs font-medium sm:max-w-40" title={email}>{email}</span>
          <span className="text-[10px] text-gray-500">{role}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-gray-500" aria-hidden="true" />
      </summary>
      <div className="absolute right-0 z-30 mt-2 w-44 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
        <Link href="/profile" onClick={() => menu.current?.removeAttribute("open")}
          className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-700 hover:bg-lamaSkyLight">
          <UserCircle className="size-4" aria-hidden="true" /> My Profile
        </Link>
        {canSwitchContext && (
          <Link href="/select-context" onClick={() => menu.current?.removeAttribute("open")}
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-700 hover:bg-lamaSkyLight">
            <Building2 className="size-4" aria-hidden="true" /> Switch campus
          </Link>
        )}
        <form action="/api/logout" method="post">
          <button className="flex w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-lamaSkyLight">
            <LogOut className="size-4" aria-hidden="true" /> Log out
          </button>
        </form>
      </div>
    </details>
  );
}
