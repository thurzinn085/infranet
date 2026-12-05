# InfraView

Sistema de gestao da infraestrutura de rede estruturada — site e PWA no mesmo
projeto (Next.js), com autenticacao completa (login, cadastro com confirmacao
de e-mail, recuperacao de senha por e-mail e sessao persistente "lembrar de mim").

## Status atual

- Login, cadastro com confirmacao por e-mail, sessao com "lembrar de mim",
  primeira conta = Administrador e Desenvolvedor (decidido no backend),
  mostrar/ocultar senha e PWA instalavel (manifest + service worker).
- A recuperacao de senha envia um link temporario por e-mail; tokens expiram e
  so podem ser usados uma vez.
- Existem apenas dois perfis: Administrador e Usuário. Administradores podem
  criar e gerenciar contas e consultar/gerenciar todas as infraestruturas.
  Usuários podem criar e gerenciar seus próprios racks, equipamentos, pontos
  de rede, certificações e itens/configuração da BOM em "Minha infraestrutura".
  Os dados de cada usuário são isolados no servidor. A BOM calcula o custo total
  estimado (quantidade × custo unitário).
- Administradores podem pesquisar contas e abrir um resumo das salas e
  equipamentos de cada usuário. Contas criadas pelo painel precisam confirmar
  o e-mail; alterações de e-mail revogam sessões e exigem nova confirmação.
- A página de configurações mostra os dados da conta e permite alterar o tema
  claro/escuro, cuja preferência é salva no navegador.
- O dashboard conta cada ponto de rede uma única vez: pontos sem avaliação
  automática ficam pendentes. Resultados legados continuam no histórico, mas
  não são tratados como certificações verificadas.
- O formulário de medições de cabos de cobre registra categoria, modo,
  comprimento, norma declarada, frequência, perda de inserção, NEXT e Return
  Loss. PASS/FAIL automático permanece desativado até serem definidos limites
  normativos oficiais aplicáveis a cada categoria, modo e frequência; os
  registros feitos até lá ficam pendentes.
- Cada usuário cadastra suas próprias salas na aba "Salas"; os racks
  selecionam uma sala já cadastrada. Nomes repetidos ignorando acentos,
  espaços e pontuação são bloqueados. Switches e patch panels exigem um rack.
  Pontos de rede podem ser associados a um equipamento e número de entrada
  tanto no patch panel quanto no switch.
- A BOM sugere um preço inicial para cada material do catálogo, mas esses
  valores são estimativas para planejamento. A lista de referências ao final
  mostra apenas os materiais adicionados à BOM; confira a cotação e ajuste o
  preço unitário antes de usar o orçamento.
- A geracao de etiquetas e metricas detalhadas ainda nao esta implementada.
  A Central de Ajuda ja esta disponivel.
- Icones do PWA (`public/icons/icon-192.png`, `icon-512.png`) sao referencias
  no manifest mas os arquivos de imagem ainda precisam ser gerados/adicionados.

## Stack

- **Next.js 16** (App Router) + **TypeScript** — frontend e backend no mesmo
  projeto (API Routes), o que atende ao requisito de site e PWA serem a
  mesma aplicacao.
- **Prisma** + **PostgreSQL** — banco de dados e modelos.
- **bcryptjs** — hash de senhas e respostas de recuperacao.
- **jose** — assinatura dos tokens de sessao (JWT).
- **Resend** — envio de e-mails de confirmação e redefinição de senha.
- **Tailwind CSS** — estilos.
- **zod** — validacao de formularios no frontend e no backend.

## Rodando localmente

```bash
npm install
cp .env.example .env   # preencher DATABASE_URL, AUTH_SECRET, etc.
npm run db:push        # cria as tabelas no banco
npm run db:protect-developer  # protege a conta inicial no banco
npm run dev
```

Acesse `http://localhost:3000`. A primeira conta criada em `/register` recebe
automaticamente os papéis de Administrador e Desenvolvedor; as seguintes
recebem o papel de Usuário. A conta de Desenvolvedor não pode ser rebaixada ou
excluída, inclusive diretamente no banco. Os perfis das demais contas podem ser
alterados por um administrador.

Se uma pessoa perder o acesso, um administrador precisa redefinir a senha. A
recuperacao automatica por e-mail ainda nao esta disponivel.

## Hospedagem / Deploy (Secao 27 da especificacao)

### Plataforma escolhida: Vercel (frontend + API) + Neon (banco de dados)

**Por que esta combinacao:**

- **Vercel** e a plataforma criada pelos mantenedores do Next.js. O plano
  gratuito ("Hobby") hospeda tanto as paginas quanto as API Routes (elas
  rodam como funcoes serverless) sob o mesmo dominio — exatamente o modelo
  "um unico sistema" exigido na especificacao. Diferente de servicos como
  Render free tier, as funcoes da Vercel nao "dormem": cada requisicao apenas
  invoca a funcao sob demanda, entao nao ha o problema classico de "servidor
  gratuito que dorme apos inatividade".
- **Neon** oferece PostgreSQL serverless com plano gratuito permanente,
  compativel com Prisma, e nao exige um servidor sempre ligado.
Essa combinacao foi escolhida sem exigir mudancas na arquitetura: por ser
Next.js full-stack, o mesmo codigo roda em dev e em producao.

### Passo a passo do deploy

1. Suba o codigo para um repositorio no GitHub.
2. Crie um banco em [neon.tech](https://neon.tech) (plano gratuito) e copie a
   `DATABASE_URL` fornecida.
3. Em [vercel.com](https://vercel.com), importe o repositorio do GitHub.
4. Em "Environment Variables", configure:
   - `DATABASE_URL` (do Neon)
   - `AUTH_SECRET` (gere uma string aleatoria longa, ex: `openssl rand -base64 32`)
   - `RESEND_API_KEY` (chave da API do Resend)
   - `EMAIL_FROM` (remetente de um dominio verificado no Resend, ex: `InfraView <no-reply@seudominio.com>`)
   - `APP_URL` (o dominio que a Vercel vai gerar, ex: `https://infranet.vercel.app`)
5. Antes do primeiro deploy funcionar de ponta a ponta, rode
   `npx prisma db push` apontando para a `DATABASE_URL` de producao (pode ser
   feito localmente, uma unica vez, para criar as tabelas).
6. Clique em "Deploy". A Vercel cuida do HTTPS automaticamente.

### Atualizando o sistema

Cada `git push` para a branch principal do repositorio gera um novo deploy
automatico na Vercel. Alteracoes no `schema.prisma` exigem rodar
`npx prisma db push` (ou `migrate deploy`) apontando para o banco de producao
antes ou logo apos o deploy.

Contas com os perfis antigos (`TECNICO` e `LEITOR`) continuam podendo entrar e
são apresentadas como Usuário. Novas contas comuns continuam usando o valor
legado `LEITOR` no banco; assim, a mudança para dois perfis na interface não
exige uma conversão destrutiva do enum de PostgreSQL. Para esse comportamento
funcionar, mantenha esses valores antigos no enum `Role`.

As novas colunas de proprietário são opcionais para preservar os registros de
infraestrutura existentes. Esses registros antigos permanecem visíveis aos
administradores; a partir da atualização, os novos registros ficam associados
à conta que os criou e usuários comuns só veem e alteram os próprios dados.
Depois de publicar uma versão que altera o `schema.prisma`, execute `npm run
db:push` com `DATABASE_URL` apontando para o banco usado pela aplicação; sem
isso, o banco não terá as colunas de proprietário necessárias ao painel.
Depois de atualizar o schema, execute `npm run db:protect-developer` com a
mesma `DATABASE_URL` para instalar a proteção SQL da conta de desenvolvedor.
Esse comando é idempotente e deve ser executado também no banco de produção.

A confirmacao de e-mail e a redefinicao de senha usam links temporarios enviados
pelo Resend. Contas existentes continuam verificadas; novos cadastros precisam
confirmar o endereco antes do primeiro login. Configure `RESEND_API_KEY`,
`EMAIL_FROM` com um remetente verificado no Resend e `APP_URL`. Antes de publicar,
execute `npm run db:push` contra o banco da aplicacao para adicionar o estado de
verificacao e a tabela de tokens.

### Verificando se esta no ar

Acesse a URL publica e confirme que `/login` carrega. Um erro 500 geralmente
indica uma variavel de ambiente ausente — checar os logs da funcao na aba
"Logs" do projeto na Vercel.

### Limites do plano gratuito

- **Vercel Hobby**: limite de execucoes/banda mensal generoso para um
  projeto escolar, mas nao indicado para uso comercial com muito trafego.
- **Neon free tier**: um projeto, com limite de armazenamento e de horas de
  computo por mes — suficiente para este sistema, mas o banco pode ficar
  temporariamente inativo apos longos periodos sem uso (volta a responder
  automaticamente na proxima consulta, com uma pequena latencia inicial).
### Se o sistema crescer

Migrar para os planos pagos de Vercel e Neon (ou para outra infraestrutura)
nao exige mudar a arquitetura do codigo — apenas trocar as variaveis de
ambiente e, se necessario, o provedor de banco.
