import { lazy, StrictMode, Suspense, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import { LoginPage } from "./pages/LoginPage";
import { AdminLoginPage } from "./pages/AdminLoginPage";
import { SessionGate } from "./features/auth/SessionGate";
import { ThemeProvider } from "./components/ui/ThemeProvider";
import { AppErrorBoundary } from "./components/ui/AppErrorBoundary";
import { PwaRegister } from "./components/ui/PwaRegister";
import { instalarMonitoramentoGlobal, registrarAcesso } from "./lib/monitoramento";
import { limparFlagsPwaAntigas } from "./lib/pwaInstall";
import { carregarRegrasApp } from "./lib/regrasOperacionais";
import { AdminAppearanceBootstrap } from "./features/admin/AdminModuleShell";
import AdminLayout from "./app/admin/(painel)/layout";
import "./app/globals.css";
import "./styles/typography.css";
import "./styles/client-prototype.css";
import "./styles/client-prototype-overrides.css";
import "./styles/client-dark.generated.css";
import "./styles/client-dark.css";
import "./styles/client-topo.css";
import "./styles/client-marca.css";
import "./styles/client-barra-abas.css";
import "./styles/admin-desktop.css";
import "./styles/admin-refinements.css";
import "./styles/staff-real.css";
import { MARK_SRC } from "@/assets/brand";
import { instalarRecargaDeVersao, moduloDaRota } from "./lib/recargaVersao";
import { demoRequested } from "./features/marketing/marketing-demo-data";

const AgendaPage = lazy(() => moduloDaRota(() => import("./pages/AgendaPage")).then((m) => ({ default: m.AgendaPage })));
const StaffPwa = lazy(() => moduloDaRota(() => import("./features/staff/StaffPwa")).then((m) => ({ default: m.StaffPwa })));
const StaffLoginPage = lazy(() => moduloDaRota(() => import("./features/staff/StaffLoginPage")).then((m) => ({ default: m.StaffLoginPage })));
const AdminWorkspace = lazy(() => moduloDaRota(() => import("./features/admin/AdminWorkspace")).then((m) => ({ default: m.AdminWorkspace })));
const VisaoGeralPage = lazy(() => moduloDaRota(() => import("./features/admin/visao-geral/VisaoGeralPage")));
const PrevisoesPage = lazy(() => moduloDaRota(() => import("./app/admin/(painel)/previsoes/page")));
const AgendaAdminPage = lazy(() => moduloDaRota(() => import("./app/admin/(painel)/agenda/page")));
const ClientesPage = lazy(() => moduloDaRota(() => import("./app/admin/(painel)/clientes/page")));
const FinanceiroPage = lazy(() => moduloDaRota(() => import("./app/admin/(painel)/financeiro/page")));
const FinanceiroAvancado = lazy(() => moduloDaRota(() => import("./features/financeiro/AdminFinanceiro")));
const MarketingExperience = lazy(() => moduloDaRota(() => import("./features/marketing/MarketingExperience")));
const MarketingMappingSales = lazy(() => moduloDaRota(() => import("./features/marketing/MarketingMappingSales")));
const MarketingPasswordGate = lazy(() => moduloDaRota(() => import("./features/marketing/MarketingPasswordGate")).then(m => ({default:m.MarketingPasswordGate})));
const DemoOperationsView = lazy(() => moduloDaRota(() => import("./features/marketing/DemoOperationsView")));
const RelatoriosPage = lazy(() => moduloDaRota(() => import("./app/admin/(painel)/relatorios/page")));
const ClubeAdminPage = lazy(() => moduloDaRota(() => import("./app/admin/(painel)/clube/page")));

function CarregandoRota() {
  return <div className="flex min-h-[50vh] items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-burgundy/20 border-t-burgundy" /></div>;
}

function RedirectTo({ to }: { to: string }) {
  useEffect(() => {
    window.history.replaceState({}, "", to);
    window.dispatchEvent(new Event("app:navigate"));
  }, [to]);
  return null;
}

function AdminRoute({ path }: { path: string }) {
  if (path === "/admin" || path === "/admin/") return <RedirectTo to="/admin/visao-geral" />;
  if (path.startsWith("/admin/liberacoes")) return <RedirectTo to="/admin/agenda?aba=liberacao" />;
  if (path.startsWith("/admin/pagamentos")) return <RedirectTo to="/admin/financeiro/avancado?aba=validacao" />;
  if (path.startsWith("/admin/parcelas")) return <RedirectTo to="/admin/financeiro/avancado?aba=recebiveis" />;

  let conteudo: ReactNode;
  // Explicit preview-only simulation: never load live production queries on demo routes.
  if (demoRequested() && (path.startsWith("/admin/visao-geral") || path.startsWith("/admin/financeiro") || path.startsWith("/admin/agenda"))) {
    const section = path.startsWith("/admin/financeiro") ? "financeiro" : path.startsWith("/admin/agenda") ? "agenda" : "geral";
    conteudo = <DemoOperationsView section={section} />;
  }
  else if (path.startsWith("/admin/visao-geral")) conteudo = <VisaoGeralPage />;
  else if (path.startsWith("/admin/previsoes")) conteudo = <PrevisoesPage />;
  else if (path.startsWith("/admin/agenda")) conteudo = <AgendaAdminPage />;
  else if (path.startsWith("/admin/clientes")) conteudo = <ClientesPage />;
  else if (path.startsWith("/admin/financeiro/avancado")) conteudo = <FinanceiroAvancado />;
  else if (path.startsWith("/admin/financeiro")) conteudo = <FinanceiroPage />;
  else if (path === "/admin/bi" || path === "/admin/power-bi") conteudo = <RedirectTo to="/admin/marketing" />;
  else if (path === "/admin/marketing/mapeamento-vendas" || path === "/admin/marketing/mapeamento-vendas/") conteudo = <MarketingMappingSales />;
  else if (path === "/admin/marketing" || path === "/admin/marketing/" || path === "/admin/marketing/previsao-anual") conteudo = <MarketingExperience />;
  else if (path.startsWith("/admin/relatorios")) conteudo = <RelatoriosPage />;
  else if (path.startsWith("/admin/clube")) conteudo = <ClubeAdminPage />;
  else if (path.startsWith("/admin/equipe")) conteudo = <AdminWorkspace />;
  // Integrações e Monitoramento são área exclusiva do Dev: o endereço antigo cai em Configurações.
  else if (path.startsWith("/admin/integracoes")) conteudo = <AdminWorkspace />;
  else if (path.startsWith("/admin/notificacoes")) conteudo = <AdminWorkspace />;
  else if (path.startsWith("/admin/configuracoes")) conteudo = <AdminWorkspace />;
  else conteudo = <VisaoGeralPage />;

  // Segurança adicional da área executiva: todas as subrotas de Marketing,
  // inclusive Mapeamento e Previsão, passam pela senha antes de renderizar conteúdo.
  if(path.startsWith("/admin/marketing"))return <Suspense fallback={<CarregandoRota />}>
    <MarketingPasswordGate>{conteudo}</MarketingPasswordGate>
  </Suspense>;
  return <Suspense fallback={<CarregandoRota />}>{conteudo}</Suspense>;
}

function App() {
  const [path, setPath] = useState(window.location.pathname);

  useEffect(() => {
    const onNavigate = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onNavigate);
    window.addEventListener("app:navigate", onNavigate);
    return () => {
      window.removeEventListener("popstate", onNavigate);
      window.removeEventListener("app:navigate", onNavigate);
    };
  }, []);

  useEffect(() => {
    // Histórico de acesso do Admin: cada tela /admin aberta. O app da cliente
    // registra por aba em AgendaPage.
    if (path.startsWith("/admin")) registrarAcesso(path);
  }, [path]);

  useEffect(() => {
    if (path === "/") {
      window.history.replaceState({}, "", "/login");
      setPath("/login");
    }
  }, [path]);

  if (path === "/login") return <LoginPage />;
  if (path === "/agenda" || path === "/app" || path === "/cliente" || path === "/agenda-legado") {
    return <SessionGate audience="cliente"><PwaRegister /><Suspense fallback={<CarregandoRota />}><AgendaPage /></Suspense></SessionGate>;
  }
  if (path === "/equipe/login") return <Suspense fallback={<CarregandoRota />}><StaffLoginPage /></Suspense>;
  if (path === "/equipe" || path.startsWith("/equipe/")) return <SessionGate audience="equipe"><PwaRegister /><Suspense fallback={<CarregandoRota />}><StaffPwa /></Suspense></SessionGate>;
  if (path === "/admin/login") return <AdminLoginPage />;
  if (path === "/admin" || path === "/admin/" || path.startsWith("/admin/")) {
    return (
      <SessionGate audience="admin">
        <AdminAppearanceBootstrap />
        <AdminLayout>
          <AdminRoute path={path} />
        </AdminLayout>
      </SessionGate>
    );
  }

  return (
    <main className="min-h-screen bg-bloom px-6 flex items-center justify-center">
      <section className="surface-glass luxury-ring max-w-md rounded-3xl p-8 text-center">
        <img src={MARK_SRC} alt="Sra. Luck" className="mx-auto mb-4 h-12 w-12" />
        <h1 className="text-xl font-semibold text-burgundy">Página não encontrada</h1>
        <p className="mt-2 text-sm text-clay/60">A área solicitada não existe neste portal.</p>
        <a href="/login" className="mt-5 inline-flex rounded-full bg-burgundy px-5 py-2.5 text-xs uppercase tracking-label text-pearl">Ir para o login</a>
      </section>
    </main>
  );
}

limparFlagsPwaAntigas();
instalarRecargaDeVersao();
// Regras operacionais (percentuais, prazo; no painel também teto e requisitos do app).
if (!window.location.pathname.startsWith("/login")) void carregarRegrasApp(window.location.pathname.startsWith("/admin"));
const cleanupMonitoramento = instalarMonitoramentoGlobal();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <AppErrorBoundary>
        <App />
        <Toaster position="top-center" richColors closeButton />
      </AppErrorBoundary>
    </ThemeProvider>
  </StrictMode>,
);

void cleanupMonitoramento;
