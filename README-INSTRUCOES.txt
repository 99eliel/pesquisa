SISTEMA DE SATISFAÇÃO - UPA DE PONTALINA
Versão 1.0.0

ARQUIVOS PRINCIPAIS
- index.html: tela da pesquisa e painel administrativo
- style.css: visual responsivo para celular, tablet e computador
- app.js: integração com Firebase, avaliações, login e relatórios
- manifest.webmanifest: instalação como aplicativo/PWA
- sw.js: atualização automática e cache do aplicativo
- icon-192.png e icon-512.png: ícones do aplicativo
- firestore.rules: regras para publicação pelo Firebase CLI
- firestore-rules.txt: cópia das regras para copiar e colar no Console Firebase
- firebase.json: configuração do Hosting e deploy das regras
- .firebaserc: vincula o projeto upa-pesquisa

ANTES DE TESTAR
1. No Firebase Authentication, ative E-mail/senha.
2. Crie o administrador no Authentication.
3. No Firestore, crie usuarios/UID_DO_ADMIN com:
   nome (string)
   email (string)
   perfil (string): admin
   ativo (boolean): true
4. Publique as regras de firestore-rules.txt em Firestore Database > Regras.

COMO TESTAR LOCALMENTE
Não abra o index.html dando dois cliques, pois os módulos do Firebase precisam de um servidor local.

Opção simples com Firebase CLI:
1. Instale Node.js.
2. Abra o terminal nesta pasta.
3. Execute: npm install -g firebase-tools
4. Execute: firebase login
5. Execute: firebase serve
6. Abra o endereço mostrado no terminal.

COMO PUBLICAR
1. Abra o terminal nesta pasta.
2. Execute: firebase login
3. Execute: firebase use upa-pesquisa
4. Execute: firebase deploy

O comando firebase deploy publica o site e também o arquivo firestore.rules.

FUNCIONAMENTO
- O paciente não precisa de login.
- Avalia Recepção, Triagem e Atendimento médico de 1 a 5 estrelas.
- Notas de 1 a 3 exigem pelo menos um motivo estruturado.
- O comentário livre é opcional.
- A pesquisa é anônima e não coleta nome, CPF ou dado clínico.
- Somente administradores ativos podem ler as avaliações.
- O painel permite filtros por período, setor e nota.
- O relatório pode ser impresso ou exportado em CSV compatível com Excel.
- O painel carrega até 3.000 avaliações por vez e mostra até 300 na tabela.

ATUALIZAÇÕES FUTURAS
Ao alterar arquivos do sistema, atualize a versão em:
- index.html: parâmetros ?v=...
- app.js: APP_VERSION
- sw.js: CACHE_VERSION e arquivos do APP_SHELL
Isso força a atualização automática do PWA sem o usuário limpar o cache.
