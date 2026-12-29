<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-escuro.svg">
    <img src="docs/logo.svg" alt="Open Map SEO" width="360">
  </picture>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="Licença: AGPL-3.0"></a>
  <a href="https://openmapseo.com/pt"><img src="https://img.shields.io/badge/cloud-openmapseo.com-2f6fed" alt="Open Map SEO Cloud"></a>
  <a href="https://openmapseo.com/pt/docs/self-host"><img src="https://img.shields.io/badge/self--host-Docker-0db7ed" alt="Hospede com Docker"></a>
</p>

<p align="center"><b>SEO local para o Google Maps, em código aberto.</b><br>Veja onde um Perfil da Empresa no Google aparece, por quê, e quanto cada leitura custa antes de gastar um crédito — no app ou pelo seu agente de IA via MCP.</p>

<p align="center">
  <a href="https://openmapseo.com/pt"><b>Usar na nuvem</b></a> ·
  <a href="https://openmapseo.com/pt/demo">Demo ao vivo</a> ·
  <a href="#para-agentes-de-ia-servidor-mcp-e-api-rest">MCP e API</a> ·
  <a href="https://openmapseo.com/pt/docs">Documentação</a> ·
  <a href="#hospede-você-mesmo">Hospedar você mesmo</a>
</p>

<p align="center"><img src="docs/screenshots/rank-grid.webp" alt="Grade de posições de um dentista de exemplo em Austin: 49 pontos no mapa, verdes onde a empresa está no top 3" width="900"></p>

<p align="center"><a href="README.md">English</a> · <b>Português</b> · <a href="README.es.md">Español</a></p>

# Open Map SEO

O Open Map SEO é uma alternativa de código aberto ao GBP Check, à BrightLocal e ao Local Falcon. Ele lê dados públicos do Google Maps, avalia um perfil de empresa contra os concorrentes por perto, acompanha posições numa grade no mapa, verifica a visibilidade em respostas de IA e rascunha o trabalho: respostas a avaliações, posts e relatórios mensais para o cliente. Nada é publicado sem a sua aprovação, exceto respostas a avaliações se você ligar a resposta automática.

O **Open Map SEO Cloud**, em [openmapseo.com](https://openmapseo.com/pt), é a versão hospedada: sem servidor, sem conta em fornecedor de dados, e cada leitura paga com créditos pré-pagos. O mesmo app é aberto sob a AGPL-3.0, então você também pode [rodar no seu próprio servidor](#hospede-você-mesmo) com as suas chaves.

O Open Map SEO não tem ligação, endosso ou afiliação com o Google, o GBP Check, a BrightLocal ou o Local Falcon. Os nomes de produtos pertencem aos seus donos.

## Por que o Open Map SEO?

- **Pague pelos dados, não por usuário.** Sem mensalidade por usuário, rode você uma leitura ou mil. Na nuvem você compra créditos; hospedando você mesmo, paga cada chamada de dados do seu próprio saldo na DataForSEO.
- **Todo custo aparece antes.** Cada leitura paga mostra o preço antes de rodar e entra num extrato que você pode conferir.
- **Nada sai sem você.** Respostas a avaliações, posts e mudanças no perfil ficam como rascunho até você aprovar. A única exceção é a resposta automática, e é você quem liga.
- **Feito para agências.** Papéis na equipe, marca própria, painéis ao vivo para clientes e relatórios mensais com link privado e PDF.
- **Feito para agentes de IA.** 214 ações da conta num servidor MCP Streamable HTTP (com OAuth 2.1 + PKCE, cartões MCP Apps e aprovações humanas) e uma API REST equivalente com chaves com escopos.
- **Os dados continuam seus.** Apague a conta inteira quando quiser, ou guarde tudo no seu próprio servidor.

## Para agentes de IA: servidor MCP e API REST

Todas as funções do app conectado (214 ações) ficam disponíveis para agentes de IA e scripts por dois transportes gerados a partir de um único registro de esquemas Zod:

- **Servidor MCP (`/api/account/mcp`)** — Streamable HTTP (`POST`, JSON-RPC 2.0) com `inputSchema`, `outputSchema` e `structuredContent` tipados, além de cartões interativos de **MCP Apps** (`text/html;profile=mcp-app`) para mapa de posições, concorrentes, avaliações e posts em clientes compatíveis.
- **API REST (`/api/account/v1`)** — As mesmas ações, entradas, códigos de erro e cabeçalhos de limite (`X-RateLimit-*`) em rotas `GET` e `POST`.
- **OAuth 2.1 + PKCE no navegador ou chaves com escopos** — Clientes MCP com suporte a OAuth (Claude, Claude Code, ChatGPT, Cursor, Codex, Gemini CLI, VS Code, Perplexity e outros) se registram dinamicamente (`/oauth/register`) e entram pelo navegador sem chave. Scripts e clientes sem OAuth usam chaves da conta (`oms_...`, criadas em **Conexões → API e MCP**) com escopos `read`, `write` ou `run` (mais `billing` no openmapseo.com), vinculadas ao papel de quem criou.
- **Gasto e publicação seguros** — Chamadas pagas ou de criação aceitam `idempotency_key` para retentativas nunca cobrarem duas vezes; edições aceitam `dry_run: true` e exigem `confirm: true` antes de publicar no Google; o conjunto curado para agentes (`/api/account/mcp?tools=best`) pausa gastos, publicações ou exclusões até aprovação humana (por formulário MCP ou link `/oauth/approval`, com limite diário opcional de créditos).
- **Skill pronta para agentes** — Carregue os passos de conexão e as regras de uso em `/openmapseo.md` ou baixe o pacote da skill em `/integrations/agent-skill.zip`.

<p align="center"><img src="docs/screenshots/api-mcp.webp" alt="Tela de Conexões mostrando as abas de API e MCP, o endereço do servidor MCP, o download da skill do agente e agentes OAuth conectados com seus escopos" width="900"></p>

Conecte pelo Claude Code (login OAuth, sem precisar de chave):

```bash
claude mcp add --transport http openmapseo https://openmapseo.com/api/account/mcp
```

Ou chame o servidor MCP direto com uma chave com escopos:

```bash
curl -X POST https://openmapseo.com/api/account/mcp \
  -H "Authorization: Bearer $OPENMAPSEO_KEY" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

No openmapseo.com, um agente também pode [preparar uma compra de créditos](https://openmapseo.com/pt/docs/buy-credits). Numa instalação própria, troque `openmapseo.com` pelo seu domínio. Referências completas: [`docs/account-api.md`](docs/account-api.md), [`docs/mcp-sign-in.md`](docs/mcp-sign-in.md) e [openmapseo.com/pt/docs/mcp](https://openmapseo.com/pt/docs/mcp).

## Funções

| Função | O que faz |
| --- | --- |
| **Saúde e proteção do perfil** | Avalie o perfil contra os concorrentes por perto, edite campos com prévia e monitore a ficha a cada hora com restauração automática de mudanças não aprovadas. |
| **Grade de posições** | Acompanhe a posição de uma palavra-chave numa grade no mapa (ARP, ATRP, SoLV) em volta de qualquer ponto, uma vez ou em campanhas semanais/mensais, com link público e PDF. |
| **Visibilidade em IA** | Verifique se Google AI Overviews, Google AI Mode, ChatGPT, Gemini, Claude e Perplexity citam a empresa — por pergunta, com agenda ou numa grade no mapa. |
| **Categorias, palavras-chave e perguntas** | Análise de categorias pelos primeiros resultados do Maps, volume local do Google Ads, lacuna de palavras com concorrentes, listas salvas e perguntas que as pessoas fazem ao Google. |
| **Posição no Google, citações e domínio** | Posições orgânicas no Google, checagem e acompanhamento de citações NAP em diretórios e visão geral de domínio e backlinks. |
| **Avaliações e posts** | Caixa única de avaliações de todos os perfis, rascunhos de resposta em lote com IA (com resposta automática opcional), imagens de post com IA e calendário que publica nos perfis conectados. |
| **Alertas do perfil e webhooks** | Avaliações novas ou negativas, mudanças na ficha, variações de posição e falhas entregues por e-mail, webhooks assinados com HMAC-SHA256, Slack ou Discord. |
| **Auditoria do site e Search Console** | Rastreamento de várias páginas do site, PageSpeed, checagens na página contra o perfil do Google e desempenho ao vivo do Google Search Console. |
| **Busca de leads e pré-análise** | Encontre empresas no Maps por ramo e cidade, rode uma pré-análise rápida ou completa e exporte o PDF para a proposta. |
| **Agências** | Seletor de vários locais, papéis na equipe, marca da agência e por cliente, painéis ao vivo somente leitura, relatórios mensais (link + PDF) e feeds de dados para Planilhas Google e Looker Studio. |
| **Extensão do Chrome** | Análise rápida ou completa de uma empresa com um clique na Pesquisa Google ou no Google Maps, além de captura de listas de leads. |
| **MCP e API REST** | 214 ações com escopos por servidor MCP Streamable HTTP (com OAuth 2.1 + PKCE e cartões MCP Apps) e API REST. |

### Telas

<table>
  <tr>
    <td width="50%" valign="top"><a href="docs/screenshots/competitors.webp"><img src="docs/screenshots/competitors.webp" alt="Concorrentes"></a><br><b>Concorrentes</b><br>Quem aparece ao seu redor no Maps, com notas, avaliações e distância.</td>
    <td width="50%" valign="top"><a href="docs/screenshots/posts.webp"><img src="docs/screenshots/posts.webp" alt="Calendário de posts"></a><br><b>Posts e calendário</b><br>As próximas semanas de relance e o calendário do mês, do rascunho ao publicado.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="docs/screenshots/ai-overview.webp"><img src="docs/screenshots/ai-overview.webp" alt="Visão geral de IA"></a><br><b>Visão geral de IA</b><br>Se seis mecanismos de IA citam a empresa, em que posição e quem mais eles citam.</td>
    <td width="50%" valign="top"><a href="docs/screenshots/client-report.webp"><img src="docs/screenshots/client-report.webp" alt="Relatório do cliente"></a><br><b>Relatório do cliente</b><br>Uma página mensal e um PDF com a marca da sua agência, prontos para enviar.</td>
  </tr>
</table>

<p align="center"><sub>O app em inglês, com dados de exemplo. Mapas © colaboradores do OpenStreetMap.</sub></p>

Um tour com dados de exemplo roda em [openmapseo.com/pt/demo](https://openmapseo.com/pt/demo). A lista completa está em [openmapseo.com/pt/features](https://openmapseo.com/pt/features).

## Começo rápido

1. Crie uma conta em [openmapseo.com](https://openmapseo.com/pt).
2. Conecte a sua empresa pelo nome ou pelo link do Google Maps. Conectar não gasta créditos.
3. Rode uma leitura de saúde ou uma grade de posições — ou conecte o seu agente de IA em **Conexões → API e MCP**. Toda leitura paga mostra o custo em créditos antes de rodar.

Prefere hospedar? Vá para [Hospede você mesmo](#hospede-você-mesmo).

## Hospede você mesmo

Precisa do [Docker](https://docs.docker.com/get-docker/).

```bash
git clone https://github.com/marcusbtc/openmapseo openmapseo && cd openmapseo
docker compose up -d
```

Abra http://localhost:3000 e crie a conta do dono. É só isso: o banco, o segredo de criptografia e as tarefas agendadas (rodadas da grade, alertas do perfil, relatórios de cliente, posts agendados e proteção do perfil) já ficam prontos dentro dos contêineres. Coloque o login e a senha da DataForSEO e as outras chaves num arquivo `.env` ao lado do `docker-compose.yml` (copie o [`.env.example`](.env.example)) e rode `docker compose up -d` de novo.

Os dados de mapa, posição e palavras vêm da [DataForSEO](https://dataforseo.com), que cobra cada chamada de um saldo pré-pago: crie uma conta, coloque saldo e ponha o login e a senha de API do painel dela em `DATAFORSEO_LOGIN` e `DATAFORSEO_PASSWORD`. Não há assinatura.

Uma instalação própria não vende nada e não precisa de conta com a gente. O Docker sobe com `BILLING=off`: toda leitura custa 0 créditos, e você paga a DataForSEO e o Google direto, com as suas chaves.

Prefere não abrir conta nos provedores? Conecte uma conta do openmapseo.com em **Configurações → Conta do openmapseo.com** e escolha o que roda nela: dados de mapa e busca, textos com IA ou imagens com IA. Essas leituras gastam os créditos pré-pagos dessa conta pelos preços da nuvem, que aparecem antes de cada clique. O resto continua nas suas chaves. Isso precisa de `BILLING=off`.

### Sem Docker

Precisa do [Node.js 22.23.4 ou mais novo](https://nodejs.org). Clone o repositório como acima e rode estes passos dentro da pasta dele.

1. Instale as dependências.

```bash
npm install
```

2. Crie o arquivo `.env`.

```bash
cp .env.example .env
```

Os valores padrão usam um arquivo SQLite em `dados/app.db` e [contam créditos](#conte-créditos). Uma conta nova não tem nenhum, então não consegue fazer uma leitura paga. Abra o `.env` e defina `BILLING="off"` para toda leitura sair de graça no app, como o Docker faz.

3. Crie o banco e compile o app.

```bash
npm run build
```

4. Suba o app.

```bash
npm start
```

Abra http://localhost:3000. Numa instalação nova, `/` e `/login` levam para `/setup`, que cria a conta do dono com "Continuar com o Google"; então defina antes `GOOGLE_OAUTH_CLIENT_ID` e `GOOGLE_OAUTH_CLIENT_SECRET` (URI de redirecionamento `APP_URL` + `/api/auth/callback/google`). Depois da instalação, `/login` e `/signup` também aceitam um e-mail e o código de 6 dígitos enviado para ele. Para usar outra porta, rode `npm start -- -p 3143`. Sem as credenciais da DataForSEO nenhuma leitura paga roda, e telas como a grade de posições e a saúde do perfil mostram dados de exemplo, então dá para explorar de graça.

Para mexer no código, rode `npm run dev` no lugar dos passos 3 e 4. O `npm run setup` é uma alternativa interativa ao passo 2: pergunta se é SQLite ou Postgres e o endereço público, grava o `.env` com um `APP_SECRET` novo e cria o banco. Quando já existe um `.env`, ele muda só as respostas que você der e mantém o segredo em uso e todas as outras linhas.

### Configuração

Todas as variáveis estão explicadas no [`.env.example`](.env.example). As que importam primeiro:

| Variável | Para quê |
| --- | --- |
| `DATABASE_URL` | `file:./dados/app.db` (SQLite, padrão) ou `postgresql://…` |
| `APP_SECRET` | Criptografa as chaves e os tokens salvos. 32 ou mais caracteres aleatórios. Vazio: o app grava um aleatório em `dados/.segredo`. |
| `APP_URL` | Endereço público, usado nos retornos de OAuth e nos links canônicos |
| `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD` | Dados reais, cobrados por chamada do seu saldo na DataForSEO. Cada chamada registra o custo. |
| `BILLING` | `off` deixa toda leitura de graça; o app mostra "leituras ilimitadas" em vez do saldo. O Docker usa `off` quando está vazio. Qualquer outro valor, como `on`, ou vazio sem Docker: o app [conta créditos](#conte-créditos). Só com `off` dá para conectar uma conta do openmapseo.com. |
| `OPENMAPSEO_ADMINS` | E-mails dos admins, separados por vírgula. Eles veem as telas de admin e recebem os relatos de bug. |
| `BUG_REPORTS_EMAIL`, `TELEGRAM_BOT_TOKEN`, `BUG_REPORTS_TELEGRAM_CHAT_ID` | Opcional. Para onde vai o "Relatar um bug": e-mails separados por vírgula (vazio: `OPENMAPSEO_ADMINS`) e um grupo do Telegram. O bot precisa estar no grupo, e o id do grupo começa com `-`. |
| `CRON_SECRET` | Protege as rotas agendadas abaixo |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | "Continuar com o Google" (obrigatório no `/setup` inicial, opcional junto ao código de 6 dígitos por e-mail em `/login`) e "Conectar com o Google" (Perfil da Empresa e Search Console). URIs de redirecionamento: `/api/auth/callback/google` e `/api/app/connect/google-empresa/callback` |
| `BETTER_AUTH_SECRET` | Assina as sessões de login. 32+ caracteres aleatórios. Vazio: derivado do `APP_SECRET`. |
| `SOURCE_CODE_URL` | Link para o seu código-fonte no rodapé do site (seção 13 da AGPL) |
| `SCRIPT_HOSTS` | Endereços dos scripts que o seu proxy acrescenta às páginas, separados por vírgula, como `https://static.cloudflareinsights.com`. O navegador executa só os scripts do app e estes. |
| `SCRIPT_POLICY` | `report-only` executa também os scripts fora da lista e mostra um aviso no console do navegador para cada um. Use quando o seu proxy acrescenta um script sem endereço. Vazio: eles são bloqueados. |
| `GOOGLE_MAPS_BROWSER_KEY` | Opcional. Chave da Google Maps JavaScript API para o mapa da pré-análise completa. O navegador vê essa chave, então restrinja-a ao seu endereço e a essa API. Vazia, ou recusada pelo Google: o mapa usa o OpenStreetMap. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Opcional. Textos com IA: rascunhos de posts, respostas a avaliações, descrições e ideias. Você também pode salvar uma chave do Claude, da OpenAI ou do Gemini em **Configurações → IA**; a chave salva tem prioridade. Modelo padrão: `claude-haiku-5-5`. |
| `GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL` | Opcional. Imagens de post com IA: "Gerar imagem com IA" no editor de posts e em "Preencher o mês". Uma chave do Gemini salva em Configurações também liga as imagens e tem prioridade. Sem chave, a ação fica escondida. Modelo padrão: `gemini-3.1-flash-image`. |

### Conte créditos

Isto é para quem divide uma instalação com outras pessoas. Quando está ligado, cada conta tem um saldo, cada leitura paga tira créditos dele, e no zero o app recusa a leitura. As telas que não custam nada continuam funcionando. Fica ligado quando `BILLING` está vazio. No Docker, escreva `BILLING=on`.

Uma conta nova começa com 0 créditos. Quem cuida do servidor adiciona mais, na pasta do app:

```bash
npm run credits:adjust -- --email ada@example.com --credits 500 --reason top-up-1
```

Com Docker, coloque `docker compose exec sistema` na frente dessa linha. Cada motivo (`--reason`) adiciona créditos a uma conta só uma vez, então escreva um novo a cada vez. Para parar de contar, defina `BILLING=off` e suba o app de novo. Os saldos e o histórico ficam.

### Em produção

**Docker.** `docker compose up -d` primeiro roda o `prepare`, um passo único que cria os segredos gerados e aplica o esquema do banco, e depois sobe o app e a `agenda`, que chama as tarefas agendadas abaixo. Se o `prepare` falhar, por exemplo numa mudança de esquema que perderia dados, o app sobe mesmo assim com o esquema anterior do banco, o `prepare` fica em `Exited (1)` e `docker compose logs prepare` mostra o motivo. Os dados ficam no volume `dados`, junto com o segredo de criptografia gerado; o `CRON_SECRET` gerado fica no volume `segredos`. Os valores do `.env` valem mais que os gerados. Para publicar por um Cloudflare Tunnel, defina `COMPOSE_PROFILES=tunel` e aponte `CLOUDFLARED_TOKEN_FILE` para o arquivo do token; na Cloudflare, ligue o domínio a `http://sistema:3000`. Defina `PORTA_PUBLICA` (por exemplo `127.0.0.1:3015`) para mudar onde o app escuta no servidor. Para usar um Postgres que roda fora deste compose, como um banco criado no seu painel de hospedagem, aponte o `DATABASE_URL` para ele, defina `DATABASE_NETWORK` com a rede Docker dele (por exemplo `shared-db`) e `DATABASE_NETWORK_EXTERNAL=true`. O app roda como o usuário `node` (1000:1000), e cada início entrega a ele os arquivos de `dados`. [`docs/architecture.md`](docs/architecture.md) diz o que muda com uma pasta do seu servidor, com `user:` e com um banco em outro lugar. Veja o [`Dockerfile`](Dockerfile) e o [`docker-compose.yml`](docker-compose.yml).

**Tarefas agendadas sem Docker.** Chame estas rotas com `Authorization: Bearer $CRON_SECRET`:

```bash
7 * * * *    curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domínio>/api/cron/scheduled-runs
5 */2 * * *  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domínio>/api/cron/profile-alerts
30 12 * * *  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domínio>/api/cron/client-reports
*/5 * * * *  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domínio>/api/cron/scheduled-posts
17 * * * *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domínio>/api/cron/profile-protection
```

**Backups (SQLite).** `npm run backup` grava uma cópia com data e hora em `BACKUP_DIR` e guarda as `BACKUP_KEEP` mais novas (padrão 14). Deixe o `BACKUP_DIR` em outro disco e rode pelo cron. `npm run backup:verify` confere a cópia mais nova. Para restaurar, pare o app e rode `npm run backup:restore -- <arquivo> --app-stopped`; o banco anterior fica guardado ao lado. Com Postgres, use os backups do seu provedor.

**Atualizações.** Faça um backup antes e rode `git pull`. Com Docker, rode `docker compose up -d --build`. Sem Docker, rode `npm install` e `npm run build`, e reinicie o app. Os dois caminhos rodam o `scripts/db.mjs`, que aplica o schema novo do banco.

**Se você vendia créditos com a sua própria chave do Stripe.** O app não recebe mais pagamentos: não há compra, renovação, recibo nem reembolso. Antes de atualizar, cancele todas as assinaturas ativas no painel do Stripe, na hora e não no fim do mês. O Stripe continua cobrando um plano que fica ativo, e o app não soma mais os créditos dele. Cancele antes da atualização, e não depois: uma conta com um plano que o app ainda vê como ativo não pode ser apagada. Depois da atualização, tire as chaves do Stripe do `.env` e apague o webhook no Stripe. Os saldos e o histórico ficam, e as pessoas gastam os créditos como antes. Uma conta não espera mais o primeiro pagamento para abrir. Para continuar vendendo, fique na versão que você tem.

**Saúde.** `GET /api/health` responde 200 quando o banco responde.

**Erros.** Os erros do servidor saem no stderr, uma linha JSON por erro.

**Admins.** Coloque os e-mails dos admins em `OPENMAPSEO_ADMINS`. A instalação inicial usa login com o Google, e as pessoas entram com o Google ou com um código de 6 dígitos enviado por e-mail; não há senhas para redefinir.

## Código aberto ou nuvem

O Open Map SEO é aberto sob a [AGPL-3.0](LICENSE). As duas versões são o mesmo app, com todas as funções. A nuvem vende créditos e tira das suas mãos a instalação e as contas nos fornecedores.

| | Nuvem | Instalação própria |
| --- | --- | --- |
| Instalação | Crie a conta e use | Docker ou Node.js no seu servidor |
| Dados de mapa, posição e palavras | Incluídos, pagos por leitura com créditos pré-pagos | A sua conta na DataForSEO, cobrada por chamada, ou uma conta do openmapseo.com |
| Créditos | Pré-pagos, com um plano mensal ou um pagamento único | Nada para comprar. Toda leitura com as suas chaves é grátis no app, ou você [conta créditos](#conte-créditos) para cada conta |
| Cadastro, e-mail e login com Google | Prontos | Você configura o e-mail e o app OAuth do Google |
| Rodadas agendadas, alertas e relatórios | Prontos | Incluídos no Docker, ou pelo seu cron |
| Atualizações e backups | Feitos por nós | Você atualiza e faz backup |
| Onde ficam os seus dados | Nos nossos servidores | No seu servidor, SQLite ou Postgres |

## Stack técnica

| Camada | Tecnologia |
| --- | --- |
| **App e interface** | Next.js 16 (App Router, Server Actions), React 19, TypeScript 6, `next-intl` (en, pt-BR, es), `lucide-react`, `sonner` |
| **Banco de dados** | Prisma 7 com SQLite (`better-sqlite3` via `@prisma/adapter-better-sqlite3`) ou PostgreSQL (`pg` via `@prisma/adapter-pg`) |
| **Autenticação e OAuth MCP** | Better Auth e `@better-auth/oauth-provider` (Google OAuth, códigos de 6 dígitos por e-mail, OAuth 2.1 + PKCE + Dynamic Client Registration) |
| **API e MCP** | MCP Streamable HTTP (`/api/account/mcp`) e REST (`/api/account/v1`) gerados de um único registro de ações em Zod 4, mais cartões HTML de MCP Apps |
| **IA e mídia** | Clientes HTTP diretos para Anthropic, OpenAI e Google Gemini (texto e geração de imagens), `sharp`, `qrcode` |
| **Dados externos e entrega** | DataForSEO, APIs do Google Business Profile e Search Console, PageSpeed Insights, OpenStreetMap, Resend, webhooks HMAC-SHA256 |
| **Extensão e testes** | Extensão do Chrome (`extension/`), Node.js `node:test`, `fast-check`, `jsdom`, `tsx`, ESLint 10 com regras próprias de arquitetura |
| **Implantação** | Docker e Docker Compose (`node:22.24-bookworm-slim`, `prepare` para o esquema, contêiner `agenda` em Alpine para cron, Cloudflare Tunnel opcional) |

## Desenvolvimento

Instale os pacotes da extensão uma vez. A checagem de tipos e os testes usam esses pacotes.

```bash
npm install --prefix extension
```

Depois rode as checagens.

```bash
npm run typecheck
npm run lint
npm test          # alguns testes precisam dos binários sqlite3 e pdftotext
npx next build
```

### Estrutura do projeto

```text
src/
  app/          só as rotas do Next.js: páginas, layouts e route handlers
  features/     uma pasta por função do produto: telas, server actions, lógica, estilos e testes juntos
                (shell, account-api, mcp-auth, mcp-widgets, grid, ai-overview, reviews, posts, competitors, ...)
  platform/     infraestrutura comum: login e sessão, banco, i18n, cifragem de segredos,
                cliente da API do Google Business, cliente da DataForSEO, clientes de IA, e-mail, uploads, config
  ui/           peças comuns da interface (links, ícones, cabeçalho, abas móveis), estados comuns e estilos globais
  demo/         auxiliar de título do navegador para as telas do app
  generated/    cliente do Prisma, gerado pelo scripts/db.mjs (não edite à mão)
messages/       textos da interface em en, pt-BR e es
prisma/         schema do banco (schema.base.prisma + prisma/models/)
docs/           arquitetura, diagramas, mapa de telas, referência da Account API/MCP e especificação de OAuth
scripts/        scripts de instalação, banco, backup, regras de lint e admin
extension/      a extensão do Chrome
```

Uma função importa de `platform/` e `ui/`, e de outra função só pelas funções que ela exporta. Os testes ficam ao lado do arquivo que testam, como `*.test.ts`, e o `npm test` acha todos sozinho. O código é escrito em inglês; a interface sai em inglês, português e espanhol (`messages/`). As notas de arquitetura e os diagramas do sistema estão em [`docs/architecture.md`](docs/architecture.md) e [`docs/diagrams.md`](docs/diagrams.md).

## Contribuição

Contribuições são bem-vindas. Leia o [`CONTRIBUTING.md`](CONTRIBUTING.md) antes de abrir um pull request. Relate vulnerabilidades de forma privada, como explica o [`SECURITY.md`](SECURITY.md), e não numa issue pública. Todos que participam seguem o [Código de Conduta](CODE_OF_CONDUCT.md).

## Licença

O Open Map SEO é licenciado sob a [GNU Affero General Public License v3.0 only](LICENSE), pela Meridian AI Labs, LLC. Você pode usar, mudar e hospedar. Se oferecer uma versão modificada como serviço para outras pessoas, precisa oferecer o código-fonte dela (seção 13).

O [`NOTICE`](NOTICE) adiciona um termo de atribuição (seção 7(b)): cópias e versões modificadas mantêm "Based on Open Map SEO by Meridian AI Labs, LLC" visível na interface, por exemplo no rodapé.

A Meridian AI Labs, LLC também licencia o Open Map SEO em termos comerciais, para quem muda o código e não quer publicar as mudanças, vende com a própria marca sem a atribuição, coloca num produto fechado ou não pode usar software AGPL. Veja o [`COMMERCIAL.md`](COMMERCIAL.md).

O nome, o logo e os ícones do Open Map SEO são marcas e não estão licenciados pela AGPL. Veja o [`TRADEMARKS.md`](TRADEMARKS.md). O código e os materiais de terceiros mantêm as próprias licenças, listadas no [`THIRD_PARTY.md`](THIRD_PARTY.md).

<p align="right"><a href="#open-map-seo">↑ Voltar ao topo</a></p>
