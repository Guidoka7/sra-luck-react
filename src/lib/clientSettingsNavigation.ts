/** Preserve only the known app-settings destination through authentication. */
export function clientSettingsDestination(path: "/login" | "/agenda", search: string): string {
  return new URLSearchParams(search).get("configuracoes") === "app" ? `${path}?configuracoes=app` : path;
}
