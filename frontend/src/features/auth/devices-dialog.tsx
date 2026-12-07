"use client";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { refresh, useQuery } from "@/lib/query";

import { useSession } from "./session";

interface Device {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  current: boolean;
}
const PATH = "/auth/sessions";

/** "Chrome on Windows" from a user-agent string; the raw string when nothing is recognised. */
export function deviceName(userAgent: string | null): string {
  if (!userAgent) return "Unknown device";
  // Order matters: Edge and Chrome also say "Safari", Android also says "Linux".
  const first = (names: string[]) => names.find((name) => userAgent.includes(name));
  const browser = first(["Edg", "Firefox", "Chrome", "Safari"]);
  const system = first(["Windows", "Android", "iPhone", "iPad", "Mac OS", "Linux"]);
  if (!browser || !system) return userAgent;
  return `${browser === "Edg" ? "Edge" : browser} on ${system === "Mac OS" ? "macOS" : system}`;
}

/** Where the account is signed in, with a way to sign one device, or all of them, out. */
export function DevicesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Devices">
      <Devices />
    </Dialog>
  );
}

function Devices() {
  const { data: devices } = useQuery<Device[]>(PATH);
  const { signOut } = useSession();

  return (
    <>
      <ul aria-label="Devices" className="grid gap-2">
        {devices?.map((device) => (
          <li
            key={device.id}
            className="flex items-center gap-3 rounded-xl border p-3 text-sm"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {deviceName(device.userAgent)}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                Signed in {new Date(device.createdAt).toLocaleString()}
                {device.ipAddress && ` · ${device.ipAddress}`}
              </span>
            </span>
            {device.current ? (
              <span className="rounded-full bg-selected px-2 py-0.5 text-xs font-medium text-selected-foreground">
                This device
              </span>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  void api(`${PATH}/${device.id}`, { method: "DELETE" }).then(() =>
                    refresh(PATH),
                  )
                }
              >
                Sign out
              </Button>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        A device that is signed out here can keep working for up to 15 minutes, until its
        current access expires.
      </p>
      <Button
        variant="outline"
        className="justify-self-start text-danger"
        onClick={() =>
          void api("/auth/logout-all", { method: "POST" }).then(() => signOut())
        }
      >
        Sign out everywhere
      </Button>
    </>
  );
}
