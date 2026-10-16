# Firebase integrado ao Web Push

O provedor existente web_push passa a enviar o mesmo aviso por Web Push e Firebase Android. Templates, variáveis, jornada, aprovação de lotes, fila, deduplicação e histórico permanecem únicos. Não há aba ou catálogo de templates Firebase.

## Configuração

Publicar primeiro o Admin com o contrato templatesCompartilhados. No drawer atual Web Push do Dev Console, usar “Usar Firebase já cadastrado”. O backend lê MOBILE_FIREBASE_SERVICE_ACCOUNT_JSON e MOBILE_FIREBASE_PROJECT_ID, valida o projeto e transfere a conta diretamente para o cofre do Admin. O JSON privado não é enviado ao navegador. O Admin também permite atualizar ou revalidar a conta no mesmo painel de Push.

A pausa geral do provedor é preservada. Usar a ativação existente de Notificações Push após validar os canais. OAuth válido comprova autenticação; não comprova entrega. Testar uma cliente autorizada e conferir o resultado antes de envios em lote. A configuração não envia mensagens.

## Compatibilidade e publicação

O registro Android reutiliza o contrato nativo existente e a tabela android_push_tokens. A migration 140 é idempotente; revisar a presença da tabela antes de aplicar em outros ambientes. Não executar migração ou copiar credenciais de produção em previews.

Publicar Admin antes do Console. O Console recusa copiar a credencial quando o contrato compartilhado não existe. Em rollback, reverter os commits; a credencial continua criptografada e as configurações VAPID são preservadas. Não apagar tokens ou templates.

## Validação

Admin: TypeScript/lint, build e 768 testes passaram. Console: validação estrutural, verificação de segredos e cinco testes da integração passaram. A suíte do Console tem uma falha preexistente em infra-scan-error-safety (422 esperado versus 503), reproduzida removendo a integração nova. Entrega real em dispositivo e fluxo autenticado em preview continuam pendentes; não foram enviadas mensagens reais.

## Publicação do Admin autorizada em 16/10/2026

Integração portada isoladamente para main, preservando as demais alterações já publicadas. Validação da versão de release: 1.078 testes em 136 arquivos, TypeScript e build. Sem mudança de banco. Rollback: reverter apenas o commit desta publicação. A vinculação da credencial e a entrega real continuam exigindo verificação autenticada; nenhum envio real foi executado.
