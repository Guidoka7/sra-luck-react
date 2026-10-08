# Segurança dos dados — respostas para a Play Console

*Play Console → Política e programas → Conteúdo do app → Segurança dos dados.*

Levantamento feito a partir do código do app da cliente (`src/pages/client`, `src/components/cliente`,
rotas `/api/cliente/*` em `worker/`). Revisar com o responsável por LGPD antes de enviar e atualizar
este arquivo sempre que o app passar a coletar algo novo.

## Visão geral

| Pergunta | Resposta |
|---|---|
| O app coleta ou compartilha algum dos tipos de dados obrigatórios? | **Sim** |
| Todos os dados coletados são criptografados em trânsito? | **Sim** (HTTPS em todo o tráfego) |
| Você oferece uma forma de os usuários solicitarem a exclusão dos dados? | **Sim** — pelo atendimento (0800 000-5282 / e-mail oficial), conforme a LGPD |
| Compartilhamento com terceiros | Somente prestadores que processam dados em nome da Sra. Luck (hospedagem, banco de dados, meios de pagamento, CRM/ERP). Pela definição da Play, processamento por prestador de serviço **não** conta como "compartilhamento" |

## Dados coletados

| Categoria Play | Tipo | Origem no app | Finalidade | Obrigatório? |
|---|---|---|---|---|
| Informações pessoais | Nome | perfil da cliente (cadastro pela equipe) | Funcionalidade do app, gerenciamento da conta | Sim |
| Informações pessoais | Outras informações (CPF, data de nascimento) | login | Gerenciamento da conta, prevenção de fraude/segurança | Sim |
| Informações pessoais | Número de telefone | cadastro da cliente; nome e telefone de quem ela indica no Clube (`IndicarFolha.tsx`) | Comunicação, funcionalidade (programa de indicação) | Não (indicação é opcional) |
| Informações financeiras | Histórico de compras / Outras informações financeiras (parcelas, pagamentos, comprovantes) | Parcelas, boletos, comprovantes | Funcionalidade do app | Sim |
| Saúde e condicionamento físico | Informações de saúde (procedimento contratado) | Início/Jornada | Funcionalidade do app | Sim |
| Fotos e vídeos | Fotos | foto de perfil, comprovante em imagem | Funcionalidade do app | Não (opcional) |
| Arquivos e documentos | Arquivos e documentos | comprovante em PDF | Funcionalidade do app | Não (opcional) |
| Atividade no app | Interações no app | linha do tempo da jornada, histórico de acesso (`worker/jornada-eventos.ts`) | Análise, atendimento, segurança | Sim |
| Informações e desempenho do app | Registros de falhas / Diagnóstico | monitoramento de erros (`/api/monitoramento/erro`, `/api/cliente/app-telemetry`) | Análise, correção de falhas | Sim |
| IDs do dispositivo ou outros | Identificador de notificação push (assinatura Web Push) | ativação de notificações | Funcionalidade do app | Não (opcional) |

Não coletados: localização, contatos da agenda do aparelho, mensagens, áudio, calendário, navegação na web,
anúncios/IDs de publicidade. A biometria é verificada **no aparelho** (WebAuthn): a digital/rosto nunca chega à Sra. Luck.

## Observações

- A indicação do Clube envia à Sra. Luck nome e telefone de **outra pessoa**, informados pela cliente.
  A política de privacidade precisa explicar esse uso (contato comercial da indicada) e a base legal.

- O app Android (TWA) em si não coleta dados: ele abre o app web da cliente no Chrome. As respostas acima
  descrevem o app web, que é o que a cliente usa.
- Se algum provedor passar a receber dados para fins próprios (ex.: marketing), a resposta de "compartilhamento" muda.
