# Migração Android — Sra. Luck React / Capacitor 8

**Status: estrutura de bootstrap para QA. Proibida publicação em produção/Google Play até concluir as etapas abaixo.**

## 1. Produto e arquitetura

- Reaproveitar a SPA React/Vite atual e o conteúdo de `dist/client` **embutido no APK/AAB**.
- Executar em WebView Android gerenciado por Capacitor 8 (não é TWA).
- Manter backend no Worker/API, Supabase e regras financeiras, sem duplicar lógica privilegiada no dispositivo.
- Acesso administrativo e Dev Console continuam separados. A versão cliente deve isolar permissões e rotas.
- Não utilizar `server.url` remoto como solução final: o app deve carregar assets locais.

## 2. Bloqueio crítico: login, /api e cookies

A SPA existente usa `fetch("/api/...")`, sessão com cookie HttpOnly do domínio web e validações de
origem. No Android, os assets rodam em uma origem local (por exemplo `https://localhost`).
**As rotas relativas /api não alcançam automaticamente a API remota**. Trocar apenas a variável
de URL ou habilitar CORS permissivo é insuficiente e inseguro: pode quebrar SameSite,
CSRF, cookies HttpOnly, autorização e logout.

Antes de homologar um binário, implementar solução arquitetural aprovada:
1. Contrato único de transporte para chamadas API, cobrindo **todos** os `fetch` e downloads.
2. Autenticação nativa robusta com tokens curtos e renovação/revogação segura,
   ou gateway/proxy de mesma origem **avaliado e testado**, sem ignorar CSRF.
3. Armazenamento seguro de credenciais no Android Keystore, jamais localStorage.
4. Testes de login/logout, expiração, troca de cliente, permissões, anexos, links externos,
   leitura de boletos e upload de comprovantes.
5. Bloqueio de URLs não confiáveis e política estrita de navegação do WebView.

**Não** expor chaves service-role ou segredos do backend no aplicativo.

## 3. Notificações nativas (FCM)

O Web Push PWA atual foi implementado para navegador e Service Worker.
No WebView nativo não tratar `PushManager`/VAPID como substituto de push Android.

Implementar, testar e monitorar:
- Capacitor Push Notifications + Firebase Cloud Messaging.
- Registro/revogação de token FCM autenticado por cliente/dispositivo no backend.
- Envio server-side com credenciais de serviço protegidas e retry/idempotência;
  permissões em Android 13+.
- Tocar na notificação abre a tela correta depois de validar sessão/permissões.
- Logout remove vínculo do token. Atualização/rotação de token não duplica assinaturas.
- Escolher prioridades e limites para reduzir custo e volume, conforme regras operacionais.

`google-services.json` pertence ao projeto Firebase da empresa e fica fora do Git.


## 3.1. Permissão Android no APK de QA (08/10/2026)

**Implementado na branch Android (não em produção):**

- `ConfiguracoesApp` reconhece o container nativo como **Instalado**, sem botão
  para instalar PWA novamente, e mantém o fluxo PWA do navegador separado.
- Android `Manifest` solicita `POST_NOTIFICATIONS` (Android 13+);
  `MainActivity` cria o canal `sra_luck_avisos`, consulta a autorização do
  sistema, pede permissão somente após o toque da cliente e abre a tela de
  configurações do Android quando bloqueada.
- `WebViewCompat.addWebMessageListener` permite **apenas a origem HTTPS oficial**
  e o frame principal, com ações fixas (`notifications:status`,
  `notifications:request`, `notifications:settings`). Não transmite CPF,
  senha, token de sessão ou URL arbitrária.
- O APK debug atualmente usa interface HTTPS remota; o script versionado
  `mobile/native/android/native-settings-bridge.js` reconcilia a tela
  Configurações até que a versão React atualizada seja publicada.
- Status visível **"Permitidas"** significa somente permissão do Android;
  **não** significa envio FCM funcionando.

**Ainda obrigatório antes de habilitar avisos reais e publicar:**

1. Criar/vincular projeto Firebase da empresa e fornecer
   `google-services.json` via ambiente seguro (nunca no Git).
2. Integrar FCM ao aplicativo Android, obter e renovar token por dispositivo.
3. Registrar/remover token no backend **autenticado por cliente**, incluindo
   troca de sessão e logout.
4. Implementar envio server-side protegido, categorias, redirecionamento,
   revogação e testes em primeiro/segundo plano.
5. Liberar status "Ativas" somente após token confirmado no servidor.
6. Testar permissão negada, reativação em Ajustes, Android 13–16 e reinstalação.

A configuração atual **não envia push FCM real** e o gate de Play Store
permanece fechado.

## 4. Recursos nativos e UX

- Android Back: navegar na hierarquia; sair do aplicativo só na tela inicial.
- Splash screen, ícone adaptativo e monochrome, sistema de cores e edge-to-edge API 36.
- Safe areas, barra de status, teclado, teclado numérico em CPF, zoom/acessibilidade.
- Câmera/galeria e seletor de arquivos: PDF, JPEG/PNG; permissões estritamente necessárias.
- Visualizador de boleto/PDF, compartilhar arquivo e links externos.
- App Links/deep links para retornos de pagamento e reabertura por notificação.
- Política offline: somente casca/estado não sensível; nunca armazenar extratos em cache aberto.
- Biometria: a implementação web atual precisa de autenticação criptográfica server-side;
  não converter flag local em proteção de login.

## 5. Google Play e segurança

- Capacitor 8 / compile e target SDK 36; Android 16 exigido para novo app em outubro/2026.
- Package ID provisório `br.com.sraluck.app` — confirmar titularidade antes do primeiro upload.
- Google Play App Signing, upload key segura e versionCode monotônico.
- AAB release (não APK de debug), política de privacidade, Data Safety, declarações de saúde,
  exclusão/retensão de dados e acesso de revisão com dados fictícios.
- Não incluir credenciais, tokens, CPF, certificados privados ou dados de cliente em logs/builds.
- Branch de Preview isolada; não fazer merge automático em `main`.
- Homologação em aparelhos físicos Android 13, 14, 15 e 16, pelo menos.

## 6. Sequência de entrega

1. Bootstrap do módulo Capacitor e geração/versionamento de `mobile/android`.
2. Reestruturação de `/api` + autenticação nativa no backend e nos clientes HTTP.
3. FCM nativo, ciclo de sessão/logout e deep links.
4. Recursos do Android e UX de loja.
5. E2E físico e varredura de segurança, finance/agenda/comprovantes.
6. Assinatura, AAB e Google Play somente depois de todos os testes.

### Critério de conclusão

Android debug compilar **não é sinal de app pronto**. O gate
`npm --prefix mobile run android:verify-release` deve permanecer bloqueando
até as evidências de cada área serem registradas sem credenciais.

## Firebase Android configurado (08/10/2026)

O arquivo cliente recebido foi verificado contra `br.com.sraluck.app` e
integrado em `mobile/native/android/firebase/google-services.json`. Esses
identificadores de cliente são públicos; **não** se trata da conta de serviço
FCM. O GitHub Actions o copia para o módulo Android e roda
`:app:processDebugGoogleServices`, verificando os recursos gerados.

A chave privada `FCM_SERVICE_ACCOUNT_JSON` continua exclusivamente no
backend (Vercel) e ainda precisa ser provisionada. A tabela de tokens também
precisa da migração aprovada antes do deploy. Ver `docs/ANDROID-FCM-SETUP.md`.
