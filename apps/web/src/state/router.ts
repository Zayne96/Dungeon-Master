import { useSyncExternalStore } from "react";

export type Route =
  | { name: "chapel" }
  | { name: "home" }
  | { name: "create" }
  | { name: "sheet"; id: string }
  | { name: "library" };

function parse(hash: string): Route {
  if (!hash || hash === "#/chapel") return { name: "chapel" };
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (parts[0] === "create") return { name: "create" };
  if (parts[0] === "sheet" && parts[1]) return { name: "sheet", id: decodeURIComponent(parts[1]) };
  if (parts[0] === "library") return { name: "library" };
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
    case "chapel":
      return "#/chapel";
    case "home":
      return "#/";
    case "create":
      return "#/create";
    case "sheet":
      return `#/sheet/${encodeURIComponent(r.id)}`;
    case "library":
      return "#/library";
  }
}

export function navigate(r: Route) {
  window.location.hash = href(r);
}
