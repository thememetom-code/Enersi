import type { MessageKey } from "@/lib/i18n/messages";
import { type Access, can } from "./access";
import type { Area } from "./areas";

export type NavItem = { href: string; label: MessageKey; icon: IconName; area: Area; group: "main" | "control" };
export type IconName = "home" | "building" | "handshake" | "box" | "users" | "clock" | "check" | "gear";

/** Pages built in the foundation phase, each guarded by the area it shows. */
export const NAV: NavItem[] = [
  { href: "/companies", label: "nav.companies", icon: "building", area: "companies", group: "main" },
  { href: "/partners", label: "nav.partners", icon: "handshake", area: "partners", group: "main" },
  { href: "/catalog", label: "nav.catalog", icon: "box", area: "catalog", group: "main" },
  { href: "/users", label: "nav.users", icon: "users", area: "users", group: "control" },
  { href: "/history", label: "nav.history", icon: "clock", area: "history", group: "control" },
  { href: "/imports", label: "nav.imports", icon: "check", area: "imports", group: "control" },
];

export function navFor(access: Access): NavItem[] {
  return NAV.filter((n) => can(access, n.area, "view"));
}
