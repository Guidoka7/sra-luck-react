# Sra. Luck — Plano de homologação para Google Play e App Store

**08/10/2026 — plano técnico, não autorização de publicação.**

A Sra. Luck mantém **uma SPA React e um módulo Capacitor**:
Android e iOS não devem ter código de negócio divergente nem cadastros separados.
O banco de produção e a operação financeira permanecem preservados.

| Critério | Android | iOS | Bloqueio atual |
| --- | --- | --- | --- |
| Capacitor 8 / bundle | QA compilado | simulador compilado | QA não é release |
| App ID | br.com.sraluck.app | br.com.sraluck.app | confirmar ID definitivo com a empresa |
| UI segura / safe areas | precisa teste físico | precisa teste físico e VoiceOver | validação visual |
| Login e sessão | QA usa HTTPS remoto | QA usa HTTPS remoto | autenticação com assets locais não homologada |
| Firebase cliente | config Android presente | plist recebido com `iphone123`: rejeitado | registrar novo app iOS com bundle correto |
| Push do SO | FCM no APK, backend preparado | APNs/FCM backend em branch | teste com dispositivo físico |
| Tokens no Supabase | tabela Android criada com RLS | migração SQL iOS **não aplicada** | habilitar após validação |
| Conta da loja | não contratada | não contratada | titularidade da empresa e cadastro |
| Binário para distribuição | AAB assinado pendente | IPA/TestFlight assinado pendente | certificados, provisionamento, QA |

## Ordem recomendada

1. Finalizar **produto e backend**: navegação, login/logout, session cookie,
   migração segura de assets locais e endereços `/api`, agenda, Pix, boletos,
   comprovantes, cliente e financeiro sem perda de dados.
2. Homologar **notificações reais**: Android FCM; iOS Firebase Messaging/APNs,
   renovar token, negar/revogar permissão, logout e entrega com aplicativo fechado.
3. Homologar **segurança e privacidade**: dados clínicos/financeiros ocultos na
   prévia de push, autenticação, RLS, política de privacidade e exclusão de
   conta conforme exigências da loja e lei.
4. Validar **acessibilidade e UX**: Android e iPhone físico, Dynamic Island,
   safe areas, teclado, links de pagamento, conectividade ruim, VoiceOver e
   retorno após suspensão/atualização.
5. Registrar **lojas no CNPJ da empresa**; Google Play Console, Apple Developer
   Program como organização quando elegível; ativar IDs e chaves corretas.
6. Gerar builds de **release assinadas**, testes internos, TestFlight, ficha de
   segurança de dados/privacidade e metadados, submissão depois da aprovação
   expressa e checklist assinado.

## Configuração iPhone

No Firebase `sra-luck`, cadastrar app Apple `br.com.sraluck.app`.
**Não** copiar um plist com `iphone123` nem editar o Bundle ID manualmente.
O validador `mobile/scripts/validate_ios_firebase.py` rejeita incompatibilidade.

A chave APNs `.p8` exige Apple Developer e deve ser carregada diretamente
no Firebase. Nunca enviar chaves privadas em chat, issue ou repositório.
A flag `IOS_APNS_CONFIGURED` fica **desligada** até APNs comprovado e teste real.

## Definição verificável de "funcionando perfeitamente"

Aprovação exige matriz de testes com evidências (modelo do iPhone, versão iOS,
versão Android, conta de teste, ação, resultado esperado/obtido) e **zero
bloqueadores P0/P1** em autenticação, financeiros, agenda e notificações.
Um build que compila não prova que clientes recebem notificações, pagam boletos
ou conseguem acessar a conta no celular.

Nenhum merge, lançamento, deploy ou alteração de dados deve ser realizado em
produção apenas com base neste plano.
