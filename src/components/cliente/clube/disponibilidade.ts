/**
 * Disponibilidade do Clube de Vantagens no app da cliente.
 *
 * O catálogo, as missões e as operações de pontos existem no backend/admin, mas a
 * aba Prêmios (ClubeScreen) ainda mostra apenas o aviso "Em desenvolvimento".
 * Enquanto esta chave for `false`, nenhum cartão do carrossel, atalho ou texto do
 * app pode prometer pontos, prêmios ou indicações (AGENTS.md §6 e §7).
 *
 * Ligar somente junto com a aba que consome saldo, catálogo e missões reais.
 */
export const CLUBE_DISPONIVEL_NO_APP = false;