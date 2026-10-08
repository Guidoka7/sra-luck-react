# Sra. Luck — Android Capacitor (QA)

Este módulo é uma **base Android nativa em desenvolvimento**, independente do deploy Vercel/Cloudflare.
**Não está pronto para Google Play**, principalmente por causa do backend baseado em URLs relativas `/api`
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
