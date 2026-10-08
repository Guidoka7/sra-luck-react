# Sra. Luck — Fundação iPhone (Capacitor 8)

**Status (08/10/2026):** desenvolvimento em branch própria. Android, React
e backend permanecem os mesmos; não há publicação App Store nem lançamento IPA.

## Plataforma e identidade

- Projeto existente: `Guidoka7/sra-luck-react`.
- Código web: `dist/client`; módulo multiplataforma: `mobile/`.
- Capacitor Core/Android/iOS/CLI: versão **8.5.2**.
- Bundle ID iOS proposto: `br.com.sraluck.app` (igual ao application ID
  Android); confirmar titularidade Apple antes de registrá-lo definitivamente.
- Gerenciador iOS: Swift Package Manager (**SPM**, padrão Capacitor 8).
- Mac com Xcode 26+ e Node.js 22+ para builds locais ou GitHub Actions macOS.
- CI temporária usa compilação **iOS Simulator Debug sem assinatura**, portanto
  não produz `.ipa` para iPhone físico nem artefato TestFlight.

## Execução no macOS, quando houver Xcode

```bash
npm ci
npm run build
npm --prefix mobile install --no-audit --no-fund
npm --prefix mobile run ios:verify-qa
npm --prefix mobile run ios:init
npm --prefix mobile run ios:sync
npm --prefix mobile run ios:open
```

**Somente QA de login**, em origem HTTPS sem enfraquecer cookies ou CORS:

```bash
export SRA_LUCK_IOS_QA_WEB_URL="https://sra-luck-react-tan.vercel.app/login"
npm --prefix mobile run ios:verify-qa
npm --prefix mobile run ios:init
npm --prefix mobile run ios:sync
```

Essa URL acessa o backend na mesma origem e preserva cookies `HttpOnly` e
`SameSite` da web. Ela exige Vercel disponível e **NUNCA** pode ser o modo de
lançamento App Store. Sem `SRA_LUCK_IOS_QA_WEB_URL`, o app serve assets
locais, mas as rotas relativas `/api` ainda exigem autenticação e transporte
seguros de produção — portanto **login local não homologado**.

Para construir no simulador:

```bash
xcodebuild -project mobile/ios/App/App.xcodeproj -scheme App \
  -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath mobile/ios/build \
  CODE_SIGNING_ALLOWED=NO build
```

## Fluxos que devem funcionar antes da App Store

1. **Sessão/autenticação:** endpoint seguro sem credenciais embutidas, mesmas
   regras de autorização por cliente e proteção CSRF; logout revoga dispositivo.
2. **Navegação:** áreas cliente (agenda, boletos, financeiro, clube e mensagens)
   com safe areas de notch e Dynamic Island, teclado e gestos iOS.
3. **Notificações:** Firebase Messaging para iOS + **APNs Apple**; permissão de
   sistema, registro de token FCM autenticado em backend e canal independente
   de Android para impedir colisões. Nada de usar Web Push PWA como nativo.
4. **Privacidade:** prévias de notificações sem dados clínicos/financeiros,
   políticas LGPD, rastreamento/permissões, exclusão de conta conforme
   procedimento legal e política da App Store.
5. **Deep links e retorno de pagamento:** validar URL/Universal Links no iPhone;
   não usar esquemas arbitrários ou redirecionamentos abertos.
6. **App Store:** cadastro Apple Developer, bundle ID, Signing Team, dispositivos,
   App Store Connect, TestFlight, revisão e metadados/privacidade.

## Firebase e APNs — ainda não configurados

O arquivo Android `google-services.json` **não funciona no iOS**. O iPhone
exige que o aplicativo iOS seja adicionado ao mesmo projeto Firebase, emitindo
seu próprio `GoogleService-Info.plist`, além da chave APNs de uma conta Apple
Developer. A chave APNs `.p8` deve ser entregue diretamente ao Firebase.
A conta de serviço FCM do **backend** não substitui a chave APNs.

Até que isso esteja configurado e testado em iPhone real, o sininho do React
não é prova de notificação na Central de Notificações do iOS.

## Gates de segurança

`npm --prefix mobile run ios:verify-release` **falha intencionalmente** sem
`mobile/ios-release-readiness.json` com todos os itens documentados aprovados.
Não criar esse arquivo apenas para liberar um build.

A automação GitHub para QA usa macOS + Xcode, sem credenciais, sem signing e sem
upload à Apple. A versão React/Android continua preservada.

## Requisitos de conta Apple

É possível começar a estrutura e compilar para o simulador sem uma assinatura
Apple Developer paga. Para TestFlight e distribuição App Store, a empresa
precisará aderir ao Apple Developer Program e configurar certificados, equipe
e chaves APNs. Quando a titularidade for da empresa, criar a conta Apple de
**organização**, não da pessoa física que está programando.

## Cadastro Firebase iOS — validação automática

Foi recebido um `GoogleService-Info.plist` do projeto `sra-luck` com
`BUNDLE_ID=iphone123`. **Não é compatível** com o binário iOS
`br.com.sraluck.app`; a configuração não foi incluída no repositório nem
no build. O Firebase não permite trocar o Bundle ID de um app já cadastrado:
cadastrar **outro app Apple** com `br.com.sraluck.app`, apelido `Sra. Luck iOS`,
e baixar novamente o plist.

Validar o novo arquivo, sem expor chaves de servidor:

```bash
python3 mobile/scripts/validate_ios_firebase.py /caminho/GoogleService-Info.plist
python3 -m unittest discover -s mobile/scripts -p test_validate_ios_firebase.py
```

O validador verifica Bundle ID, Firebase project ID, Sender ID, Firebase iOS App ID
e campos mínimos. Não configura APNs nem autoriza push. O novo plist deve ser
fornecido antes de habilitar o SDK de Firebase iOS no target Xcode.
