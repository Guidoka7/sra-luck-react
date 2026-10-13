/** Mantém a preferência do painel independente do tema próprio da cliente. */
export function aplicarTemaPainel(tema: "light" | "dark", pathname: string) {
  const cliente = ["/login", "/agenda", "/app", "/cliente", "/agenda-legado"].includes(pathname);
  const raiz = document.documentElement;
  raiz.classList.toggle("dark", !cliente && tema === "dark");
  if (cliente) raiz.style.removeProperty("color-scheme");
  else raiz.style.colorScheme = tema;
}
