# Sonoplastia Mansour — o app da equipe

App instalável (PWA) para a equipe de sonoplastia: escala, trocas, avisos, cursos com prova e certificado,
carteirinha e notificações. Roda 100% de graça: **Firebase (plano Spark)** + **GitHub Pages** + **GitHub Actions**.

> Este é o projeto **1 de 2**. O projeto 2 (`sonoplastia-validacao`) é o site público onde se confere o QR code
> da carteirinha e do certificado. Veja o `LEIAME.md` da pasta de cima para a ordem geral.

---

## O que você precisa

- Uma conta Google (para o Firebase) e uma conta no GitHub.
- Nada para instalar no computador, se você publicar pelo GitHub (o próprio GitHub compila o app).
  Se quiser rodar no seu PC: Node 20+ e `npm install` / `npm run dev`.

Tempo estimado de configuração: 40 a 60 minutos.

---

## Passo a passo

### 1. Criar o projeto no Firebase
1. Entre em <https://console.firebase.google.com> › **Adicionar projeto** › nome (ex.: `sonoplastia-mansour`).
2. Pode desligar o Google Analytics.
3. **Fique no plano Spark (gratuito).** Não ative o Blaze. O app foi feito para nunca precisar dele.

### 2. Ativar o login com Google
**Build › Authentication › Vamos começar › Google › Ativar** (escolha seu e-mail como e-mail de suporte) › Salvar.

### 3. Criar o banco (Firestore)
**Build › Firestore Database › Criar banco de dados** › escolha **modo de produção** e uma região
(`southamerica-east1`, São Paulo, é a mais próxima). A região não muda depois.

### 4. Registrar o app Web e colar as chaves
1. **Configurações do projeto (engrenagem) › Geral › Seus apps › ícone `</>`** › dê um apelido › Registrar.
2. O bloco `firebaseConfig` do projeto `sonoplastia-mansour` **já está preenchido** em `src/config/firebase.config.ts`.
   (Esses valores não são segredo: quem protege os dados são as regras do passo 6.)
3. **Configurações do projeto › Cloud Messaging › Configuração da Web › Pares de chaves › Gerar par de chaves.**
   A chave deste projeto **já está colada** em `vapidKey`, no mesmo arquivo.

### 5. Endereços do projeto
Em **`src/config/app.config.ts`** já estão os endereços do usuário `iasdmansour` (confira; só mude se criar os repositórios com outros nomes):

- `urlValidacao`: `https://iasdmansour.github.io/sonoplastia-validacao/` (endereço do projeto 2; vai dentro dos QR codes).
- `repositorioGithub`: `iasdmansour/sonoplastia-app` (só serve para o “disparo imediato” opcional).

### 6. Publicar as regras de segurança e o índice
**Importante:** sem as regras, o banco fica bloqueado (ou, pior, aberto, se você escolher o modo de teste).

- **Pelo console (mais fácil):** Firestore › aba **Regras** › apague tudo, cole o conteúdo de
  `firebase/firestore.rules` › **Publicar**.
- Índice: Firestore › aba **Índices › Composto › Adicionar índice**: coleção `notificacoes`,
  campo `para` = **Matriz contém** (*Array contains*), campo `criadoEm` = **Decrescente**, escopo **Coleção**.
  (Se esquecer, o sino de notificações avisa no console do navegador com um link para criar com um clique.)
- **Pelo terminal (alternativa):** `npm i -g firebase-tools`, `firebase login`, `firebase use --add`,
  `firebase deploy --only firestore`.

### 7. Criar o primeiro diretor (direto no Firebase)
Firestore › **Iniciar coleção** › ID da coleção: `membros`. O **ID do documento é o seu e-mail Google, tudo em minúsculas**
(ex.: `estevao@gmail.com`). Campos:

| Campo | Tipo | Valor |
|---|---|---|
| `nome` | string | Seu nome completo |
| `email` | string | o mesmo e-mail, minúsculo |
| `perfil` | string | `diretor` |
| `situacao` | string | `ativo` |
| `nivel` | string | `pleno` |
| `entrada` | string | data no formato `2026-12-01` |

Depois disso, todos os outros membros você cadastra **dentro do app** (Membros › Novo membro).
Só quem está cadastrado consegue entrar.

### 8. Publicar no GitHub
1. Crie um repositório **público** chamado `sonoplastia-app` (precisa ser público para Pages e Actions serem grátis).
2. Suba esta pasta inteira, **incluindo a pasta oculta `.github`** (é ela que tem as automações).
   O caminho mais seguro é pelo terminal:
   ```
   git init
   git add .
   git commit -m "Primeira versão"
   git branch -M main
   git remote add origin https://github.com/iasdmansour/sonoplastia-app.git
   git push -u origin main
   ```
   (Subir arrastando arquivos no site do GitHub costuma esquecer a `.github`.)
3. No repositório: **Settings › Pages › Build and deployment › Source: GitHub Actions.**
4. **Settings › Actions › General:** deixe as Actions habilitadas (é o padrão).
5. Aba **Actions**: o fluxo “Publicar o app” roda sozinho a cada alteração (se falhou por causa do passo 3, clique em *Re-run*).
   Quando ficar verde, o app está em `https://iasdmansour.github.io/sonoplastia-app/`.

### 9. Liberar o endereço no login Google
Firebase › **Authentication › Configurações › Domínios autorizados › Adicionar domínio**: `iasdmansour.github.io`.
Sem isso o botão “Entrar com Google” dá erro.

### 10. Agendador de notificações (conta de serviço)
É o “servidor” gratuito do app: a cada ~5 minutos ele manda os pushes da fila, cria os lembretes (véspera às 18h,
3 h antes), cobra prazos e limpa dados antigos para você nunca estourar a cota.

1. Firebase › **Configurações do projeto › Contas de serviço › Gerar nova chave privada**. Baixa um arquivo `.json`.
2. GitHub › repositório › **Settings › Secrets and variables › Actions › New repository secret**:
   nome **`FIREBASE_SERVICE_ACCOUNT`**, valor = **o conteúdo inteiro** do `.json`.
3. **Apague o arquivo `.json` do seu computador** e nunca o coloque no repositório.
4. Aba **Actions › Enviar notificações › Run workflow** para testar. Deve ficar verde.
   No app, o **Painel** do diretor mostra um alerta vermelho enquanto o agendador não rodou.

### 11. Primeiro acesso
1. No celular, abra o endereço do app, **instale** (Android: botão “Instalar”; iPhone: Safari › Compartilhar ›
   *Adicionar à Tela de Início*) e abra pelo ícone novo.
2. Entre com Google e **permita as notificações**.
3. Entre em **Membros › seu nome › Mais › Gerar carteirinha** (cria seu número e o código do QR).
4. **Configurações:** nome da igreja, cor, logo, assinatura do certificado, funções (Mesa de som, Projeção…),
   regras da escala e das trocas, horários.
5. **Gerar escala › Cultos fixos:** cadastre os cultos que se repetem; depois **Montar os cultos do mês**,
   **Gerar automaticamente**, ajuste à mão e clique em **Publicar**. Todos recebem push.
6. **Membros › Novo membro:** cadastre a equipe (o e-mail precisa ser o da conta Google da pessoa).

---

## Como funciona o dia a dia

- **Escala:** o app sugere (rodízio, níveis, indisponibilidades) e você edita. Só o diretor altera a escala publicada.
  Os membros podem **trocar dia por dia** com um colega (o colega aceita no app), **abrir um pedido** para quem estiver
  livre assumir, ou se **oferecer para assumir** o dia de alguém. Ninguém “escolhe” um colega para cobrir o seu dia.
  A aprovação do diretor nas trocas é opcional (vem desligada; liga em Configurações › Escala e trocas).
- **Avisos:** mural + push; dá para exigir confirmação de leitura e agendar o envio.
- **Cursos (só no computador):** Cursos › Novo curso. Aulas de texto, vídeo/imagem/áudio/PDF por **link** (YouTube, Drive etc.
  aparecem na hora, sem subir arquivo) e provas. Controle quem acessa (todos, turmas, situação ou pessoas).
- **Certificados:** automáticos ao concluir ou liberados por você. Ficam em *Provas e certificados* e podem ser revogados.
  O QR do certificado leva ao site de validação.
- **Carteirinha:** imagem para compartilhar, só dentro do app; quem está em treinamento recebe a de “treinamento”.
- **Backup:** Relatórios › **Exportar tudo** baixa um `.zip` com todos os dados. Faça de vez em quando.
- **Trocar logo/ícone do app:** substitua os PNGs de `public/icons` (mesmos nomes e tamanhos) e publique de novo.

---

## Limites do plano grátis (Spark) e como o app respeita

Firestore Spark: ~50 mil leituras, 20 mil gravações e 20 mil exclusões por dia; 1 GiB guardado.
O app foi desenhado para uma equipe pequena ficar muito abaixo disso: não usa escuta em tempo real (nada fica
“ouvindo” o banco), guarda cache no aparelho, usa contagens agregadas no painel, regrava um único documento por
prova/aula (sem histórico longo), reduz a foto para cerca de 12 KB e roda uma limpeza diária (notificações > 30 dias,
auditoria > 60 dias etc.). Não usa Cloud Functions nem Storage (que exigiriam o plano pago).

## O que você precisa saber (limitações honestas)

- **Notificações dependem do agendador do GitHub**, que costuma atrasar de 5 a 15 minutos e pode pular execuções
  em horários de pico. Lembretes de véspera/3 h antes toleram isso; avisos “urgentes” podem demorar.
  O GitHub desativa agendamentos de repositório parado por 60 dias: o app já faz um commit mínimo automático
  se o repositório ficar 45 dias sem mudanças. Mesmo assim, olhe a aba Actions de vez em quando.
- **iPhone:** push só funciona com **iOS 16.4+** e o app **instalado na tela inicial**.
- **Prova corrigida no aparelho do aluno:** as questões objetivas são corrigidas no navegador de quem faz.
  Alguém técnico poderia forçar uma nota. Para cursos cujo certificado é importante, use emissão **manual**
  (você libera depois de conferir) ou inclua questões dissertativas.
- **Telefones:** membros enxergam o WhatsApp dos colegas escalados (para combinar trocas).
- **Repositório público:** o código fica visível. Isso é seguro porque os valores do Firebase na web não são segredos e a
  chave da conta de serviço fica só no *Secret*. Nunca coloque senhas ou chaves no código.
- **Login Google no iPhone instalado** às vezes abre pelo redirecionamento em vez de janelinha; o app já trata isso.
- **Horário de Brasília** (UTC−3 fixo, sem horário de verão).

## Entrada bloqueada? (instalação e notificações)

O app **exige** instalação (no celular) e notificações ativadas. Quem estiver sem elas vê uma tela de bloqueio com o
passo a passo. Exceções:
- Pessoa específica: Membros › nome › aba **Mais** › marque **Dispensar a exigência de notificações para esta pessoa**.
- Diretor num aparelho que não suporta push: botão **“Entrar assim mesmo (só diretor)”** na própria tela.
- Para desligar as exigências para todos: Configurações › **Acesso ao app**.
- Se você mesmo ficar trancado: no Firestore, no seu documento `membros/seu-email`, crie o campo booleano `liberarGate = true`.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| “Falta configurar o Firebase” | Cole as chaves e a `vapidKey` no passo 4 e publique de novo. |
| “Entrar com Google” dá erro de domínio | Passo 9 (domínio autorizado). |
| “Acesso não autorizado” | O ID do documento em `membros` precisa ser o e-mail **minúsculo**, igual ao da conta Google. |
| Tela em branco / 404 no GitHub Pages | Passo 8.3 (Source: GitHub Actions) e confira se a aba Actions ficou verde. |
| “Missing or insufficient permissions” | Regras não publicadas (passo 6) ou pessoa sem cadastro em `membros`. |
| Sino não carrega / erro de índice | Crie o índice composto do passo 6. |
| Push não chega | Painel sem alerta vermelho? Veja Actions. Celular instalou o app e permitiu notificação? Está no horário de silêncio (22h–7h)? No iPhone, iOS 16.4+? |
| Actions: “Falta o segredo FIREBASE_SERVICE_ACCOUNT” | Passo 10.2 (nome exato do segredo). |

## Testes que valem a pena fazer antes de soltar para a equipe

As regras de segurança (`firebase/firestore.rules`) foram escritas com cuidado, mas **não foram testadas no emulador do Firebase**
durante a construção. Antes de cadastrar todo mundo, faça este roteiro com uma conta de membro de teste:
1. Membro **não** consegue abrir Membros/Configurações/Escala de edição (o app esconde; as regras também bloqueiam).
2. Membro consegue pedir troca, aceitar troca e **só** assim a escala muda.
3. Membro **não** consegue ler a coleção de outro membro nem editar `perfil`, `situacao` ou e-mail.
4. Qualquer pessoa, **sem login**, abre o site de validação com um código e **não** consegue listar documentos.
5. Prova: faça uma como membro, veja a nota, veja o certificado (e o QR validando no outro site).
6. Mande um aviso e veja se o push chega com o app fechado (espere até ~5 min, ou use o token de disparo imediato).

Se algo der “permission-denied” em uso legítimo, me mande a mensagem e o que a pessoa estava fazendo.

## Disparo imediato (opcional)

Em Configurações › Notificações você pode colar um **token do GitHub** (fine-grained, só para este repositório,
permissão *Actions: Read and write*). Ele fica guardado só no seu navegador e faz o agendador rodar na hora ao enviar
um aviso, em vez de esperar os ~5 minutos.

## Estrutura da pasta

```
sonoplastia-app/
├─ src/                    código do app (React + TypeScript)
│  ├─ config/              firebase.config.ts e app.config.ts  ← você mexe aqui
│  ├─ pages/               telas do membro  ·  pages/admin/ telas do diretor
│  ├─ lib/ components/ state/
│  └─ sw.ts                serviço que recebe as notificações
├─ public/icons/           ícones do app
├─ firebase/               firestore.rules e firestore.indexes.json
├─ worker/notificar.mjs    agendador de notificações (roda no GitHub Actions)
├─ .github/workflows/      deploy.yml (publica o app) e notificar.yml (agendador)
└─ LEIAME.md
```

## Para rodar no seu computador (opcional)

```
npm install
npm run dev        # abre em http://localhost:5173
npm test           # testes do gerador de escala e das notas
npm run build      # gera a pasta dist/
```
Em desenvolvimento (`npm run dev`) as exigências de instalação/notificação ficam desligadas.
