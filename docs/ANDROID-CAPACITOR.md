# Sra. Luck — aplicativo Android (Capacitor 8)

## Estado e separação de ambientes

Este projeto é a versão **nativa Android do aplicativo da cliente**. Reutiliza o frontend Vite/React do repositório, sem publicar o Dev Console e sem alterar a produção.
O pacote `br.com.sraluck.clientes` é **provisório**. Antes da primeira publicação, a empresa deve aprovar nome, titularidade, domínio oficial, package ID e cadastro da Play Console.

O frontend compilado é gerado em `dist/client`. O backend de `/api/*` **não** está incluído no APK: ele continua em HTTPS/Vercel. Hoje a autenticação usa cookies de sessão e URLs relativas, de modo que a origem local do Capacitor (`https://localhost`) não mantém automaticamente o mesmo contexto de cookies do domínio de produção.

**Bloqueador da versão distribuível:** escolher, implementar e testar um transporte seguro para API e sessão nativas. Não contornar o problema removendo autenticação, embutindo service-role keys, habilitando HTTP, liberando CORS indiscriminadamente ou copiando cookie HttpOnly para JavaScript.

## Como gerar o projeto nativo

Em um computador com Node.js 22, JDK 21, Android Studio/SDK (API 36) e rede:

```bash
npm ci
npm run build
npx cap add android             # apenas na primeira vez
npx cap sync android
npx cap open android
```

O workflow de bootstrap executa a instalação do Capacitor e a geração inicial do projeto, versionando o resultado na branch de integração. Depois de versionado o projeto Android, usar `npx cap sync android` (não repetir `cap add`).

Comandos de build após validar a camada de API:

```bash
cd android
./gradlew assembleDebug
./gradlew bundleRelease
```

`bundleRelease` sem configuração de assinatura **não** representa um AAB pronto para Play Store. Keystore, alias e senhas devem ficar fora do Git e preferencialmente nos segredos de CI.

## Preview remoto opcional — somente desenvolvimento

`CAPACITOR_WEB_URL=https://<dominio-de-preview-confiavel>` ao executar `npx cap sync android` permite testar, **temporariamente**, a interface hospedada junto com `/api` na mesma origem. Trata-se de modo de desenvolvimento, não de uma solução para distribuir o app compilado. `CAPACITOR_RELEASE=true` impede a configuração de server remoto.

## Funcionalidades por etapa

- [x] Fonte de configuração Capacitor, webDir correto, navegação Android inicial e isolamento das rotas admin/equipe.
- [ ] Android `android/` gerado e testado em CI/Android Studio.
- [ ] Auth/Cookies/API HTTPS com frontend empacotado, incluindo upload multipart e PDFs.
- [ ] Web Push substituído por FCM nativo; backend deve vincular token FCM ao usuário autenticado, revogar no logout, suportar rotação de token, permissões e envio.
- [ ] Biometria segura ligada à sessão e à identidade; remover a indicação de proteção se não for real.
- [ ] Splash, ícone adaptativo, status/navigation bar, safe area, links externos e recebimento de arquivos.
- [ ] Testar offline, sessão expirada, back button, permissões, upload/abertura de boleto, crashes e rede instável em Android real.
- [ ] Configurar signing/release, versionCode, versionName, política de privacidade, exclusão de dados, Data Safety e testes internos/fechados no Play Console.

## Segurança

Não adicionar `google-services.json` de produção, `.jks`, `key.properties`, certificados, tokens de API ou dados de clientes ao repositório. O build de homologação deve usar usuários sintéticos. Não promover para main até o login nativo e o conjunto de regressão estarem comprovadamente corretos.
