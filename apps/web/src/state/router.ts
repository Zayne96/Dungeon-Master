import { useSyncExternalStore } from "react";

export type Route =
  | { name: "home" }
  /** `join`: the room to go back to once the hero is made. */
  | { name: "create"; join?: string }
  | { name: "sheet"; id: string }
  | { name: "library" }
  | { name: "tables"; board?: boolean }
  | { name: "table"; id: string }
  /** `hero`: take this seat at once. */
  | { name: "join"; code: string; hero?: string }
  | { name: "tv"; id: string };

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (parts[0] === "create")
    return parts[1] ? { name: "create", join: decodeURIComponent(parts[1]) } : { name: "create" };
  if (parts[0] === "sheet" && parts[1]) return { name: "sheet", id: decodeURIComponent(parts[1]) };
  if (parts[0] === "library") return { name: "library" };
  if (parts[0] === "tables")
    return parts[1] === "board" ? { name: "tables", board: true } : { name: "tables" };
  if (parts[0] === "table" && parts[1]) return { name: "table", id: decodeURIComponent(parts[1]) };
  if (parts[0] === "join")
    return {
      name: "join",
      code: decodeURIComponent(parts[1] ?? ""),
      ...(parts[2] ? { hero: decodeURIComponent(parts[2]) } : {}),
    };
  if (parts[0] === "tv" && parts[1]) return { name: "tv", id: decodeURIComponent(parts[1]) };
  return { name: "home" };
}

const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => "",
  );
  return parse(hash);
}

export function href(r: Route): string {
  switch (r.name) {
    case "home":
      return "#/";
    case "create":
      return r.join ? `#/create/${encodeURIComponent(r.join)}` : "#/create";
    case "sheet":
      return `#/sheet/${encodeURIComponent(r.id)}`;
    case "library":
      return "#/library";
    case "tables":
      return r.board ? "#/tables/board" : "#/tables";
    case "table":
      return `#/table/${encodeURIComponent(r.id)}`;
    case "join":
      return r.code
        ? `#/join/${encodeURIComponent(r.code)}${r.hero ? `/${encodeURIComponent(r.hero)}` : ""}`
        : "#/join";
    case "tv":
      return `#/tv/${encodeURIComponent(r.id)}`;
  }
}

export function navigate(r: Route) {
  window.location.hash = href(r);
}
