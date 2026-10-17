# FCM nativo Android — Sra. Luck

## Estado do projeto

Este código prepara o canal Firebase Cloud Messaging (FCM) no Android,
registrado por cliente autenticada, conectado aos avisos que já alimentam o
sininho e o Web Push. **Sem a configuração Firebase e a migração, o APK continua
recebendo apenas avisos internos**. Não representar a permissão Android como
entrega concluída.

- Android Capacitor: `br.com.sraluck.app` (package ID de QA; confirmar antes
  da primeira publicação na Play Store).
- Backend: `worker/android-push-api.ts` e `worker/android-fcm-sender.ts`.
- Mensagem existente: `notificacoes_cliente` → `notificacao_logs` →
  `worker/push-multicanal.ts` (Web Push e FCM).
- Banco: `supabase/migration_140_android_fcm_push.sql` (RLS sem acesso direto).
- Android SDK: Firebase Messaging, serviço
  `SraLuckFirebaseMessagingService`. Android 13+ requer `POST_NOTIFICATIONS`.
- QA remoto: Java ↔ WebView autorizado apenas em
  `https://sra-luck-react-tan.vercel.app`; não há serviço FCM sem o
  `google-services.json`.

## Configuração exigida pela empresa (NÃO adicionar chaves no Git)

1. Entre em https://console.firebase.google.com e crie/selecione um projeto
   Firebase **da Sra. Luck**, usando uma conta controlada pela empresa.
2. Cadastre um aplicativo **Android** com Package Name `br.com.sraluck.app`
   (somente depois de aprovar o ID definitivo na Play Store).
3. **Concluído em 08/10/2026:** o `google-services.json` enviado e validado
   corresponde a `br.com.sraluck.app` no projeto Firebase `sra-luck`.
   A configuração pública do cliente foi adicionada ao **repositório privado**
   em `mobile/native/android/firebase/google-services.json`. O CI a copia
   para `mobile/android/app/google-services.json` e valida o app ID e os
   recursos gerados pelo plugin Google Services.
4. **Opcional:** se a empresa preferir não versionar o arquivo cliente,
   configure `ANDROID_GOOGLE_SERVICES_JSON_BASE64` em GitHub Actions Secrets
   e substitua a cópia do arquivo do repositório. O JSON cliente não é
   uma conta de serviço e não autoriza o envio FCM. A chave de API de cliente
   deve ficar restrita às APIs Firebase no Google Cloud Console.
5. No Google Cloud Console do mesmo projeto Firebase, confirme que a
   **Firebase Cloud Messaging API (V1)** está habilitada. Crie a identidade
   de serviço de envio com escopo mínimo e a permissão para enviar mensagens.
   Guarde a chave da conta de serviço em cofre seguro, com rotação prevista.
6. No **projeto Vercel que atende `/api/cliente/*`**, crie a variável **Secret**
   `FCM_SERVICE_ACCOUNT_JSON` com o JSON integral da conta de serviço,
   somente no ambiente de destino. O backend usa OAuth2 RS256 e a API
   `https://fcm.googleapis.com/v1/projects/{project_id}/messages:send`.
   **A chave privada nunca vai para o APK.**
7. Aplique a migration `140_android_fcm_push` no Supabase correspondente
   ao backend (após backup e revisão); confirme a tabela com RLS ligada.
8. Faça o merge/deploy backend **somente após a configuração e CI verde**;
   acompanhe `notificacao_logs` sem publicar tokens nem CPF nos logs.
9. Recompile o Android QA após a configuração dos passos 5–8.
   Confira que a CI concluiu `:app:processDebugGoogleServices`,
   gerou `google_app_id` e `gcm_defaultSenderId`, e entregou o APK.
   O aplicativo agora pode inicializar o SDK Firebase e obter token FCM,
   mas **não receberá notificações reais sem o backend e sua conta de serviço**.
10. Instale em aparelho Android 13+, entre com conta de homologação,
    autorize notificações, confira a inscrição no endpoint autenticado
    `/api/cliente/push/android/status?deviceKey=<id>` sem expor o token, e
    dispare um aviso de homologação pela central administrativa.
11. Verifique três situações: app aberto, em segundo plano e encerrado.
    Verifique toque no aviso e logout; ao sair a inscrição daquele aparelho
    deve ser removida. Testar bloqueio manual de permissões no Android.
12. Só considerar **"Ativas"** após token registrado, credenciais configuradas
    e recebimento de teste confirmado no aparelho. Nunca notificar cliente
    sem sessão autorizada. Para envio silencioso ou de alta prioridade,
    obedecer aos controles de ruído, horários e consentimento da empresa.

## Checklist de segurança

- Tokens por cliente/dispositivo, backend service role, sem policy pública.
- Token de instalação não pode alterar o vínculo de outra cliente.
- Expiração/limpeza automática após resposta de token removido pelo FCM.
- CSRF/same-origin e sessão HttpOnly em `register/unregister`.
- `onNewToken` não chama API sem cookie autenticado; ao retornar ao app o
  token renovado é registrado, e no logout é desvinculado.
- Não imprimir JSON Firebase, OAuth access_token, FCM token, CPF ou payloads.
- Configuração QA não é a arquitetura final de release: `server.url` do
  Capacitor deve ser removido, com API/sessão nativa homologadas, antes do AAB.

## Problemas conhecidos / critérios de aceite

- **Projeto Firebase Android vinculado:** os identificadores públicos foram
  integrados. Sem credenciais de envio no backend e sem migration/deploy,
  o sininho funciona, mas o FCM real NÃO funciona.
- **Sem migration/deploy backend:** `register` retorna erro, logo FCM continua
  pendente; o JS não deve mostrar estado "Ativas".
- **FCM envia HTTP 200, mas aparelho não recebe:** verificar Package Name,
  `google-services.json`, app instalado, permissões/canal Android, economia
  de bateria, e mensagens em foreground/background. O HTTP 200 significa
  aceitação pela API, não prova de exibição.
- **Aplicação publicada na Play Store:** testes com build assinado, sem
  `server.url` remoto, dados de teste e documentação de privacidade.


## Ações Android nativas (protocolo `-a2`, branch de QA)

As notificações continuam saindo do mesmo catálogo, aprovação, fila e banco. O backend
seleciona até dois botões pelo `tipo` gravado: parcela vencida/a vencer → **Pagar agora**
e **Ver parcelas**; comprovante rejeitado → **Enviar comprovante**; pagamento
confirmado → **Ver pagamento**; agendamento, jornada e clube → as telas
existentes correspondentes. Se não houver identificação de parcela válida, não
oferecer pagamento direto.

O APK compatível envia ao registro autenticado o `device_key` já existente com
sufixo `-a2`. A instalação antiga continua usando o mesmo UUID; nenhuma nova
tabela, credencial ou template é necessário. O Worker usa **FCM data-only** para
essa versão, para que `FirebaseMessagingService.onMessageReceived` crie os CTAs
também em segundo plano. Para tokens sem esse sufixo, preserva a notificação
legada (`notification+data`). A chave FCM segue somente no backend.

O `PendingIntent` usa exclusivamente ações em lista fechada; não aceita URL
livre. A `MainActivity` abre uma rota interna `/agenda` e, quando necessário,
passa o UUID da parcela. O React só exibe cobrança/comprovante após consultar a
API com a sessão autenticada e validar que a parcela pertence à cliente. Se
paga, em conferência ou em estado inesperado, não inicia novo pagamento.

**Antes de publicação:** aprovar testes automatizados, gerar APK debug de QA,
instalá-lo em um dispositivo autorizado, registrar novamente o token a2,
enviar *um* aviso de teste e validar os botões com app aberto, em segundo plano
e encerrado. Cobrir logout/troca de cliente, permissão negada, parcela paga,
comprovante em análise, ausência de internet e versão antiga do APK. Não
considerar HTTP 200 FCM prova de entrega física; confirmar pela exibição e toque
no aparelho. Publicação de APK depende de nova compilação/instalação, não apenas
do deploy React. Recursos iOS/PWA não são alterados nesta etapa.
