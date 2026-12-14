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

## Estado desta implementação

A base nova inclui verificação de texto em destaque, contas de visitante/utilizador/administrador, histórico associado à conta autenticada, feeds RSS identificados e análise assistida por Ollama. As notícias só são apresentadas quando recebidas das fontes; não são criados artigos de demonstração. As imagens são extraídas dos próprios feeds, e imagens genéricas ou sem associação editorial identificável não são usadas; se não houver uma imagem disponível, o portal indica essa ausência.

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
