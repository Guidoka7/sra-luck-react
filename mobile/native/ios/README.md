# iOS nativo — Sra. Luck

Este diretório guarda **apenas especificações e código fonte próprio**. O projeto
Xcode é gerado pela ferramenta oficial Capacitor 8 no Mac e fica em `mobile/ios/`
(ignorado nesta fase para não versionar projetos parciais de QA). A CI fornece um
artefato de fonte do Xcode e uma compilação **somente para simulador**.

## Configuração nativa a executar no projeto gerado (fase 2)

1. Cadastrar **iOS** no MESMO projeto Firebase `sra-luck`, com bundle ID
   `br.com.sraluck.app` depois de confirmar a identidade Apple definitiva.
2. Baixar **GoogleService-Info.plist** (cliente público; contém identificadores,
   jamais é a chave privada de servidor FCM). Não adicionar a este repositório.
3. Configurar Firebase Messaging para Swift via Swift Package Manager, com
   `FirebaseApp.configure()` e mapeamento correto do APNs token para FCM.
4. Habilitar *Signing & Capabilities > Push Notifications* e
   *Background Modes > Remote notifications* no target correto.
5. Na conta Apple Developer, gerar chave APNs .p8 e enviá-la **diretamente**
   na aba Cloud Messaging do Firebase (com Key ID e Team ID). Nunca colocar
   a chave .p8 no GitHub, React, JSON do cliente ou chat.
6. Implementar o registro por sessão autenticada em endpoint iOS próprio,
   com `device_key`, ciclo de renovação/revogação no logout, log e proteção RLS.
   **Não** inserir tokens APNs no campo `android_push_tokens` ou fingir
   que um token APNs é FCM — são identificadores diferentes.
7. Testar em iPhone físico: primeiro plano, background, app encerrado, troca
   de conta, logout, renovação de token, autorização/negação do iOS e destinos.
8. Publicar no TestFlight somente após gate `ios:verify-release` e assinatura.

O QA remoto via `server.url` usa HTTPS da web só para conferir login e interface.
Não é estratégia de publicação App Store, e **não habilita push nativo**.

**Dados sensíveis** nunca devem constar nos logs, notificações em tela bloqueada
nem arquivos da CI. Não exibir CPF, valores ou dados de cirurgia nas prévias de push.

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
