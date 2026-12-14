# VERIFICA.PT

Nova implementação da plataforma, criada de forma independente. Os projetos nas pastas vizinhas servem apenas como referência; não são copiados, alterados nem usados para importar dados.

## Requisitos

- Node.js 20 ou superior
- npm

## Executar localmente

Na pasta `VERIFICA-PT`:

```powershell
npm.cmd install
npm.cmd run dev
```

O comando inicia a API local e o frontend. Abre o endereço indicado pelo Vite (normalmente <http://localhost:5173>). A aplicação também arranca sem uma base Supabase; nesse caso, o histórico fica só neste navegador.

## Publicar a aplicação completa numa VPS

O GitHub Pages só publica ficheiros estáticos e não executa esta API nem o Ollama. Para manter contas, histórico, administração e análise, esta configuração usa Docker Compose numa VPS Linux: o servidor entrega o frontend e a API no mesmo domínio, enquanto o Ollama fica numa rede privada do Docker. O Caddy trata do HTTPS.

São necessários:

- Uma VPS com Docker Compose, domínio próprio e DNS apontado para o endereço da VPS.
- Portas TCP 80 e 443 acessíveis para o Caddy obter e renovar o certificado HTTPS.
- Memória e armazenamento suficientes para o modelo Ollama. Recomenda-se pelo menos 8 GB de RAM; a inferência por CPU pode ser lenta.
- Um projeto Supabase configurado e as credenciais SMTP necessárias, guardadas apenas no servidor.

### Opção sem custo para experimentar

A Oracle disponibiliza recursos Always Free, incluindo uma VM Arm com até 2 OCPU e 12 GB de RAM, mas exige verificação da conta com cartão, a capacidade pode não estar disponível e instâncias consideradas pouco utilizadas podem ser recuperadas. Não é uma opção com disponibilidade garantida; com 2 OCPU, a análise Ollama pode ser lenta. Consulta os [limites oficiais da Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) antes de criares a conta.

Para evitar pagar por um domínio, podes usar um subdomínio gratuito do [DuckDNS](https://www.duckdns.org/), por exemplo `verifica-pt.duckdns.org`, se estiver disponível. Isso não é um domínio `.pt`: o registo `.pt` é pago, conforme o [preçário oficial](https://www.pt.pt/pt/dominio/precos/).

1. Cria a conta Oracle e escolhe cuidadosamente a região principal. Cria uma VM Ampere A1 Flex com Ubuntu ARM64, até 2 OCPU e 12 GB de RAM. A Oracle limita estes recursos gratuitos à região principal da conta.
2. Atribui um endereço IPv4 público e permite tráfego de entrada TCP nas portas 80 e 443 na rede da Oracle. Limita o acesso SSH (porta 22) ao teu próprio IP sempre que possível.
3. Cria um subdomínio no DuckDNS e aponta-o para o IPv4 público da VM. Instala o Docker Engine e o plugin Docker Compose seguindo a [documentação oficial para Ubuntu](https://docs.docker.com/engine/install/ubuntu/).
4. Continua com os passos abaixo, usando o subdomínio DuckDNS como `APP_DOMAIN`. Guarda a chave Supabase e os dados SMTP apenas em `backend/.env` na VPS.

Na VPS, clona este repositório e prepara os ficheiros locais de configuração:

```sh
git clone https://github.com/andresoquendo1504/VERIFICA-PT.git
cd VERIFICA-PT
cp .env.example .env
cp backend/.env.example backend/.env
```

Edita o `.env` da raiz e define `APP_DOMAIN` para o teu domínio. Edita `backend/.env` e configura `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e as variáveis SMTP. Não copies credenciais para o repositório. O Compose encaminha o backend para o Ollama interno; o seu porto não é publicado na Internet. Confirma também no Supabase que o URL público `https://TEU_DOMINIO/` está definido como URL do site e permitido nas URLs de redirecionamento de Auth.

Inicia os serviços:

```sh
docker compose up -d --build
docker compose logs -f ollama-model app caddy
```

Na primeira execução, o Ollama descarrega `gemma3:4b` para um volume persistente, o que pode demorar. Quando o DNS estiver correto, o Caddy disponibiliza o site em `https://APP_DOMAIN`. Para atualizar depois de alterações no GitHub:

```sh
git pull
docker compose up -d --build
```

O workflow do GitHub Actions executa testes, build, validação do Compose e construção da imagem Docker em cada push para `main` e em pull requests. A publicação online só fica ativa depois de criares e configurares a VPS, o domínio, o Supabase e o SMTP.

## Estado desta implementação

A base nova inclui verificação de texto em destaque, contas de visitante/utilizador/administrador, histórico associado à conta autenticada, feeds RSS da RTP, Observador e CNN Portugal e análise assistida por Ollama. Só classifica uma alegação como confiável ou potencialmente falsa quando há evidência direta em pelo menos duas fontes independentes; a falta de resultados continua inconclusiva e não é tratada como prova de falsidade. As notícias só são apresentadas quando recebidas das fontes; não são criados artigos de demonstração. As imagens são extraídas dos próprios feeds, e imagens genéricas ou sem associação editorial identificável não são usadas; se não houver uma imagem disponível, o portal indica essa ausência.

## Ollama e análise de texto

Instala e inicia o Ollama localmente e descarrega um modelo compatível, por exemplo:

```powershell
ollama pull gemma3:4b
```

O backend procura as definições opcionais em `backend/.env`; podes partir de `backend/.env.example`. `OLLAMA_BASE_URL` predefinido é `http://127.0.0.1:11434` e `OLLAMA_MODEL` predefinido é `gemma3:4b`. O conteúdo submetido é enviado para o endereço Ollama configurado. Mantém URLs privadas e credenciais apenas no `.env`, que está excluído do Git.

As publicações RSS são pistas relacionadas, não prova de veracidade. Sem correspondências em pelo menos duas fontes editoriais distintas, o resultado é sempre inconclusivo. A ausência de resultados nunca é tratada como prova de falsidade.

## Configurar Supabase (opcional)

1. Cria um projeto em [Supabase](https://supabase.com/).
2. No painel do projeto, abre **SQL Editor** e executa, por ordem de nome, todos os ficheiros em `supabase/migrations/`. A migração inicial cria as tabelas; a migração de contas prepara os perfis, o histórico de utilizadores e a criação segura de contas. As migrações não apagam tabelas ou dados.
3. Em **Project Settings → API**, copia a URL do projeto e a chave secreta de servidor/service role.
4. Acrescenta `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` ao `backend/.env`, mantendo as outras definições existentes. Não coloques a chave de servidor no frontend nem a envies em mensagens.
5. Reinicia `npm.cmd run dev`. A API indica `"supabase":"configurado"` em `http://127.0.0.1:3001/api/health`.

O backend usa a chave secreta apenas no servidor. As tabelas têm Row Level Security ativado e não concedem acesso direto às chaves públicas; as operações passam pela API local. Quando o Supabase estiver configurado, o histórico de cada visitante fica isolado pelo identificador do navegador e o de cada utilizador autenticado fica associado à respetiva conta. Sem configuração, o histórico continua local e a interface informa essa condição.

O registo usa um e-mail verdadeiro, inicia sessão imediatamente e envia uma única mensagem de boas-vindas em português. No Supabase, desativa **Confirm email** no fornecedor de e-mail para não exigir confirmação. A opção **Esqueci-me da palavra-passe** envia um código de utilização única em português através do SMTP configurado em **Authentication → SMTP Settings**. O código é validado no backend antes de permitir a definição da nova palavra-passe.

O e-mail de boas-vindas é enviado pelo backend através de Nodemailer. Copia as variáveis SMTP de `backend/.env.example` para `backend/.env`; para Gmail, usa uma senha de aplicação nova em `SMTP_PASS`. `SMTP_FROM` deve ser o endereço autorizado pelo servidor SMTP e pode ser igual a `SMTP_USER`. O `.env` está excluído do Git: nunca coloques credenciais no frontend nem as envies em mensagens. Se o SMTP do backend falhar, a conta continua criada e com sessão iniciada, e a aplicação informa que o e-mail de boas-vindas não foi enviado.

O registo público cria sempre contas com a função `user`; a função não é aceite do formulário. Para designar o primeiro administrador, regista primeiro a conta e, como proprietário do projeto, executa no SQL Editor uma atualização pelo e-mail dessa conta:

```sql
update public.profiles as profile
set role = 'admin'
from auth.users as auth_user
where profile.id = auth_user.id
  and lower(auth_user.email) = lower('EMAIL_DO_ADMIN');
```

O administrador autenticado pode consultar estatísticas e gerir funções e estado de outras contas. As rotas administrativas validam a sessão e a função no backend.
