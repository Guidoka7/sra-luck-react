import { waitUntil } from "@vercel/functions";

type BackgroundContext = { waitUntil: (p: Promise<unknown>) => void };
type WebHandler = { handleRequest: (request: Request, context?: BackgroundContext) => Promise<Response> };

let handlerPromise: Promise<WebHandler> | undefined;

function loadHandler(): Promise<WebHandler> {
  if (!handlerPromise) {
    const builtHandlerPath = "../dist/server/vercel-handler.mjs";
    handlerPromise = process.env.VITEST || process.env.NODE_ENV === "test"
      ? import("../server/vercel-handler")
      : import(/* @vite-ignore */ builtHandlerPath);
  }
  return handlerPromise;
}

/**
 * Trabalho em segundo plano na Vercel. A entrada Web Standard (`fetch(request)`) NÃO recebe um
 * contexto com waitUntil: sem isto, o Worker recebia `ctx` undefined e esperava dentro da
 * requisição tarefas que deveriam rodar depois da resposta (webhook do RD preso até 300 s,
 * 16 mil timeouts entre 29/09 e 01/10/2026). A API oficial é `waitUntil` de @vercel/functions;
 * o trabalho continua sujeito ao limite da função, por isso cada tarefa tem orçamento próprio.
 * Quem já traz um contexto usa o dele. O servidor Node do Coolify (server/serve.mjs) não passa
 * por aqui: a imagem Docker não tem node_modules, então ele chama o bundle direto com o próprio
 * waitUntil.
 */
export const contextoVercel: BackgroundContext = { waitUntil: (p) => { waitUntil(p); } };

function contextoDeFundo(context?: Partial<BackgroundContext>): BackgroundContext {
  return typeof context?.waitUntil === "function" ? (context as BackgroundContext) : contextoVercel;
}

// Vercel supplies a native Request (with an absolute URL) to this entry point.
export default {
  async fetch(request: Request, context?: Partial<BackgroundContext>): Promise<Response> {
    return (await loadHandler()).handleRequest(request, contextoDeFundo(context));
  },
};
