# Reconciliação RD Station × Sra. Luck — contrato de leitura (16/10/2026)

## Regra de segurança inegociável
- O **RD Station CRM é somente leitura**. Nenhuma rota de reconciliação usa POST, PUT, PATCH ou DELETE no RD; não cria ou altera contatos, negociações, funis ou atividades no CRM.
- O endpoint de reconciliação também **não escreve no banco Sra. Luck**. Não importa vendas, não edita clientes, não reprocessa registros, não altera progresso/cursor da importação, não marca decisões humanas e não aciona webhooks.
- Um agente IA/MCP futuro receberá **somente evidências resumidas e sugestões de diagnóstico**. Nenhuma ferramenta com acesso de escrita ao RD é permitida. Se houver proposta de correção **no sistema Sra. Luck**, ela precisa de permissão específica, aprovação humana por ação, conferência dos dados atuais, auditoria e fluxo operacional separado. Recusar propostas de alteração no próprio CRM.

## Escopo da primeira implementação
Endpoint técnico/admin autenticado (GET):
`/api/admin/integrations/rd-station/reconciliacao?funil=<pipeline_id>&pagina=1`

- Funil **precisa constar entre os selecionados** na configuração da importação. Configuração deve estar em modo `data_fechamento`; a consulta recusa qualquer modo diferente ou seleção genérica "todos os funis".
- Fonte real: **GET RD /crm/v2/deals**, 100 negociações por página, com o mesmo filtro RDQL exato `closed_at` preenchido e `tipo-de-agendamento-presencial-ou-online` como `Presencial` ou `Online`. Validação local repetida como defesa. Inclui *todos* os status e etapas do funil selecionado.
- Leitura de saída **somente de IDs** no banco: `novas_vendas.rd_station_id`, `cliente_id`, `status`, `tipo_agendamento_crm`, `rd_updated_at`, `rd_excluido_em`, e decisões nos `integracao_importacao_itens`. Não lê documentos pessoais, contatos ou históricos financeiros.
- Categorias por ID: **presente com cliente vinculada, venda aguardando cadastro, ausente, pendente de revisão, decisão humana anterior, duplicado local, divergência de modalidade, snapshot desatualizado e resultado de origem inconsistente**.
- Retorna apenas `rd_id`, categoria, código e **proposta textual codificada, nunca execução**. Não retorna nomes, CPF, e-mails, telefone, prontuários, payload de contato ou tokens.
- No máximo 100 páginas por funil por chamada explícita. Uma página com exatamente 100 pode ter continuação; não a presumir terminal. Falhas da API do RD (inclusive 400/422/429) ou da leitura local interrompem a reconciliação; sem *fallback* para consulta genérica.

## Limites de confiança
Uma página identifica divergências observadas naquela amostra, **não prova a completude nem a paridade global**. Por isso a resposta sempre contém `paridade_global_comprovada: false`. Mesmo uma página sem divergências não significa "100% sincronizado".

Para comprovar todas as negociações elegíveis: congelar um marco temporal, percorrer a seleção inteira com cursor de auditoria independente e retomável, confirmar integridade de paginação/ordenação e evolução da origem, cruzar conjuntos de IDs por funil e registrar inconsistências/revisões. A importação de clientes e seus cursores são independentes; reconciliação nunca os altera. A execução incremental futura deverá evitar releituras inúteis e respeitar a cota RD.

## Revisão humana para agentes
`ausente` é sugestão de investigação, não ordem de importar; `excecao_humana` nunca deve ser automaticamente revertida; `divergencia_modalidade` deve confrontar a origem antes de qualquer ajuste local. Ações de correção na Sra. Luck exigem aprovação humana e endpoint de domínio validado; ações que modifiquem o RD permanecem **proibidas**, mesmo com aprovação.

## Validação e implantação
- Testes unitários em `worker/crm-reconciliacao.test.ts`.
- Homologar endpoint M2M usando o papel `viewer`; rejeitar chamadas não autorizadas.
- Validar respostas de falha RD 401/422/429/timeout, leitura sem retorno parcial e mascaramento de dados.
- Verificar CI, build Worker, contrato real RDQL, execução com funil de teste e confirmação de nenhum dado modificado.
- **Não habilitar agentes autônomos nem declarar paridade total** antes da validação e do fluxo de aprovação.
