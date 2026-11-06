/**
 * Leitura paginada do Supabase (PostgREST) para consultas em massa do Worker.
 *
 * O PostgREST corta toda resposta em `max_rows` (1.000 no Supabase e em
 * `qa/isolado/supabase/config.toml`). Uma consulta sem `range` devolve só as
 * primeiras 1.000 linhas, sem erro e sem aviso — e um `.limit(5000)` também é
 * cortado em 1.000 (achado SL-08 da auditoria de 06/11/2026). Toda leitura
 * agregada (painéis, filas, relatórios, rotinas) deve passar por aqui:
 *
 * - pagina em blocos de `TAMANHO_PAGINA`, que não pode passar de `max_rows`
 *   (uma página menor que a pedida é tratada como a última);
 * - `lerTodasAsLinhas` termina a ordenação com uma chave única (`id` por
 *   padrão). Sem esse desempate, linhas com o mesmo valor de ordenação (ex.:
 *   parcelas criadas no mesmo INSERT têm o mesmo `created_at`) podem se repetir
 *   ou sumir entre uma página e outra;
 * - para no `limite` (padrão `LIMITE_LINHAS_PADRAO`) e devolve
 *   `truncado: true` em vez de cortar em silêncio. Quem chama decide como
 *   avisar (flag na resposta, aviso no painel ou erro explícito);
 * - em erro devolve `data: []`, para que ninguém use uma leitura parcial.
 */

export const TAMANHO_PAGINA = 1000;
// Mesmo teto dos helpers locais que existiam em admin-api e na visão geral
// ("limite operacional de 100 mil registros"), para não reduzir a capacidade.
export const LIMITE_LINHAS_PADRAO = 100_000;

/** Mensagem pública quando uma leitura excede o limite e a tela não pode exibir dados incompletos. */
export const MENSAGEM_LEITURA_TRUNCADA = "A consulta excedeu o limite operacional de leitura. Os dados não foram exibidos para evitar números incompletos.";

export type PaginaSupabase<T> = { data: T[] | null; error: unknown };

export interface LeituraPaginada<T> {
  data: T[];
  error: unknown;
  /** Existem mais linhas do que o limite permitido; `data` traz só as primeiras `limite`. */
  truncado: boolean;
}

export interface OpcoesPaginacao {
  /** Linhas por requisição. Não pode passar do `max_rows` do PostgREST. */
  tamanhoPagina?: number;
  /** Teto de linhas lidas. Acima dele a leitura volta com `truncado: true`. */
  limite?: number;
}

export interface OpcoesLeitura extends OpcoesPaginacao {
  /** Coluna única usada como último critério de ordenação. Padrão: `id`. */
  chaveUnica?: string;
  /** Direção do desempate pela chave única. Padrão: crescente. */
  chaveUnicaAscendente?: boolean;
}

/** Forma mínima do query builder do supabase-js usada pela paginação. */
export interface ConsultaPaginavel<T> {
  order(coluna: string, opcoes?: { ascending?: boolean }): ConsultaPaginavel<T>;
  range(de: number, ate: number): PromiseLike<PaginaSupabase<T>>;
}

function inteiroPositivo(valor: number | undefined, padrao: number) {
  return Number.isInteger(valor) && Number(valor) > 0 ? Number(valor) : padrao;
}

/**
 * Lê todas as páginas de `carregar(de, ate)` (intervalo inclusivo, como o
 * `range` do supabase-js). Quem chama é responsável por uma ordenação total
 * (terminada em chave única) e por aplicar o `range`; prefira
 * `lerTodasAsLinhas`, que garante as duas coisas.
 */
export async function lerPaginas<T>(
  carregar: (de: number, ate: number) => PromiseLike<PaginaSupabase<T>>,
  opcoes: OpcoesPaginacao = {},
): Promise<LeituraPaginada<T>> {
  const tamanho = inteiroPositivo(opcoes.tamanhoPagina, TAMANHO_PAGINA);
  const limite = inteiroPositivo(opcoes.limite, LIMITE_LINHAS_PADRAO);
  const linhas: T[] = [];
  // A última página pede uma linha além do limite: se ela vier, há mais
  // dados do que o permitido e a leitura é marcada como truncada.
  for (let de = 0; de <= limite; de += tamanho) {
    const ate = Math.min(de + tamanho - 1, limite);
    const resultado = await carregar(de, ate);
    if (resultado.error) return { data: [], error: resultado.error, truncado: false };
    const lote = resultado.data ?? [];
    linhas.push(...lote);
    if (linhas.length > limite) return { data: linhas.slice(0, limite), error: null, truncado: true };
    if (lote.length < ate - de + 1) return { data: linhas, error: null, truncado: false };
  }
  return { data: linhas, error: null, truncado: false };
}

/**
 * Lê todas as linhas de uma consulta do supabase-js. `criar` deve devolver uma
 * consulta nova a cada chamada (o builder do supabase-js é mutável), já com
 * filtros e ordenação principal; o desempate por chave única e o `range` são
 * aplicados aqui.
 */
export function lerTodasAsLinhas<T>(
  criar: () => ConsultaPaginavel<T>,
  opcoes: OpcoesLeitura = {},
): Promise<LeituraPaginada<T>> {
  const chave = opcoes.chaveUnica ?? "id";
  const ascending = opcoes.chaveUnicaAscendente ?? true;
  return lerPaginas<T>((de, ate) => criar().order(chave, { ascending }).range(de, ate), opcoes);
}

function mensagemDoErro(error: unknown) {
  if (error && typeof error === "object" && "message" in error) return String((error as { message: unknown }).message);
  return String(error);
}

/**
 * Para leituras que não têm como avisar a tela sobre dados incompletos:
 * lança em erro e também quando a leitura foi truncada.
 */
export function exigirLeituraCompleta<T>(leitura: LeituraPaginada<T>, contexto: string): T[] {
  if (leitura.error) throw new Error(`${contexto}: ${mensagemDoErro(leitura.error)}`);
  if (leitura.truncado) throw new Error(`${contexto}: a leitura excedeu o limite operacional de linhas.`);
  return leitura.data;
}
