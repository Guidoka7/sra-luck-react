# Sra. Luck — Capacitor Android e iOS (QA)

Este módulo é a **base nativa Android + iOS em desenvolvimento**, independente do deploy Vercel/Cloudflare.
**Não está pronto para Google Play nem App Store**, principalmente por causa do backend baseado em URLs relativas `/api`
e do Web Push que precisa ser substituído por FCM dentro do WebView.

## Ambiente
- Node.js 22+
- Android Studio compatível com Capacitor 8
- JDK 21 e Android SDK API 36
- Capacitor 8.5.2

## Gerar o projeto Android real

```bash
# Raiz do repositório (não alterar produção):
npm ci
npm run build

# Módulo Android:
cd mobile
npm install
npm run android:init     # gera mobile/android/ pela ferramenta oficial
npm run android:sync
npm run android:open     # abrir Android Studio
```

Depois que a plataforma tiver sido gerada, **versionar `mobile/android`** (exceto caches, builds
e segredos) e migrar o fluxo de API/autenticação de modo seguro antes de gerar releases.

`npm run android:verify-release` falha enquanto os requisitos do documento
`docs/ANDROID-CAPACITOR.md` não forem homologados.

**Nunca** colocar `server.url` apontando para a produção como atalho de release:
essa propriedade é destinada a live reload/desenvolvimento. O binário deve conter os arquivos Vite locais.

Package ID `br.com.sraluck.app` é provisório para QA e precisa ser aprovado antes de
registrar o app na Play Store. Arquivos `.jks` / `.keystore`, `google-services.json`
e credenciais nunca devem ser versionados.


## APK debug de homologação do login (08/10/2026)

O primeiro APK compilou, mas não autenticava: os arquivos embutidos no Android eram
servidos por `https://localhost` e as chamadas `/api/cliente/auth` e
`/api/cliente/session` não alcançavam a API HTTPS/cookies do domínio web.

**Correção temporária EXCLUSIVA para APK debug:** no GitHub Actions, a variável
`SRA_LUCK_ANDROID_QA_WEB_URL=https://sra-luck-react-tan.vercel.app/login` faz
o Capacitor abrir a aplicação HTTPS na **mesma origem** de seu backend. Assim
o cookie `HttpOnly; Secure; SameSite=Lax` e as proteções CSRF existentes
continuam intactas, sem permissões de CORS amplas nem segredos no aparelho.

- O APK depende de conexão de rede; **este APK de QA usa conteúdo remoto**.
- Verificar que o login funciona no endereço HTTPS no navegador antes do teste Android.
- Desinstalar o APK debug anterior antes de instalar a nova build se ocorrer
  `INSTALL_FAILED_UPDATE_INCOMPATIBLE`; os runners assinam debug com chaves diferentes.
- Testar login correto/incorreto, sessão, logout e retorno ao app no Android real.
- **Não enviar este APK à Google Play:** `server.url` é só um diagnóstico/solução
  temporária de QA. A arquitetura de release permanece com assets locais e
  exige implementar transporte API e sessão nativos com testes.
- Para builds locais **sem** o modo remoto, não definir a variável.
- `SRA_LUCK_ANDROID_RELEASE=true` bloqueia a combinação com `server.url`.

A produção Vercel, Supabase e suas contas não são modificadas por este procedimento.


## Fundação iPhone / iOS (08/10/2026)

A plataforma iOS também está disponível via **Capacitor 8.5.2 + SPM**,
sem duplicar a SPA React ou as integrações de clientes. Consulte
`docs/IOS-CAPACITOR.md` antes de começar e não confunda o projeto Xcode
com um release App Store.

```bash
# Somente macOS com Xcode 26+; sem Apple Developer para o simulador
npm ci && npm run build
npm --prefix mobile install --no-audit --no-fund
npm --prefix mobile run ios:verify-qa
npm --prefix mobile run ios:init
npm --prefix mobile run ios:sync
npm --prefix mobile run ios:open
```

O GitHub Actions **iOS Capacitor Simulator QA** valida o bundle ID
`br.com.sraluck.app` e compila `App.app` de simulador, sem certificados.
**Esse artefato não instala diretamente em iPhone físico.**

O iOS precisa ser cadastrado separadamente no projeto Firebase `sra-luck` e
configurado com **APNs** da Apple; o `google-services.json` do Android não serve.
Não inserir `GoogleService-Info.plist`, certificados ou chaves privadas na branch.
`npm --prefix mobile run ios:verify-release` deve permanecer bloqueado
até autenticação, permissões, notificações e exigências App Store homologadas.
