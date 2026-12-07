# Redator de Atas FEPESCA

Aplicação web estática para organizar reuniões da FEPESCA, registrar presenças, estruturar pautas e informes, gerar texto institucional de ata e exportar em DOCX.

## Funcionalidades

- Cadastro e controle de presenças
- Registro de pautas, informes e transcrição
- Geração de ata institucional
- Exportação da sessão em JSON
- Exportação da ata em DOCX
- Geração de CSV de presenças
- Geração de apresentação em PPTX

## Como usar

1. Abra o arquivo `index.html` no navegador.
2. Em **Identificação**, escolha **Colegiado da FEPESCA** ou **NDE da FEPESCA** e preencha os dados da reunião. Ao abrir uma reunião compartilhada, o Redator exibe a instância já cadastrada.
3. Revise a prévia da ata.
4. Exporte em DOCX ou salve a sessão em JSON.

## Troca com o diretor

1. Antes de enviar qualquer coisa, clique em `Salvar Sessão`.
2. Envie o JSON da sessão ao diretor.
3. Quando ele devolver, salve primeiro a sua versão atual.
4. Se ele devolveu a reunião inteira, use `Abrir Sessão`.
5. Se ele devolveu só pautas ou informes, use `Mesclar JSON` na aba correspondente.
6. Depois de carregar, revise a ata, gere o DOCX e só então envie para a IA final.

## Fluxo com IA e transcrição

1. Durante a reunião, preencha os campos telegráficos de `Pautas` e `Informes` na ordem das falas.
2. Após a reunião, obtenha o resumo da transcrição gerado pela IA a partir do áudio.
3. Cole esse resumo na aba `Transcrição`, para manter o registro de apoio dentro da sessão.
4. Vá para a aba `Ata` e clique em `Gerar texto base`.
5. Revise a prévia da ata e, em seguida, clique em `Baixar DOCX`.
6. Clique em `Copiar prompt IA`.
7. Para a IA final, envie em conjunto: o DOCX gerado, o prompt copiado e o resumo da transcrição.
8. Use o DOCX como base institucional, os textos telegráficos como estrutura do debate e o resumo da transcrição como apoio factual.
9. Depois que a IA devolver a versão final, revise nomes, cargos, decisões, responsáveis, prazos e votações antes de circular o documento.

## Publicação online

Este projeto pode ser publicado diretamente no GitHub Pages, sem build e sem servidor.


## Reuniões compartilhadas

Abra **Reuniões compartilhadas** no menu do Redator. A lista reúne as reuniões do Conselho da FEPESCA e do NDE para as quais a conta tem acesso. Quem organiza pode criar uma reunião e autorizar colaboradores por e-mail. A permissão de edição permite incluir, editar e excluir pautas e informes. A permissão de consulta permite acompanhar a reunião. O organizador pode mudar ou revogar os acessos.

Uma reunião aberta sincroniza as alterações a cada cinco segundos. Se outra pessoa salvar o mesmo item primeiro, o editor mantém o texto digitado e avisa que há uma nova versão. O botão **Baixar sessão para ata** gera um JSON compatível com **Importar Sessão** no Redator.

A área compartilhada funciona no site publicado ou em um servidor HTTP local.

### Redigir uma reunião compartilhada

Na reunião, clique em **Abrir esta reunião no Redator**. Com uma ata compartilhada aberta, use **Nova reunião** para abrir o formulário de criação e iniciar outra ata, ou **Histórico de reuniões** para consultar as reuniões cadastradas. As abas **Pautas** e **Informes** editam os temas da reunião compartilhada e exibem a descrição publicada. O registro telegráfico, as presenças, a transcrição e a minuta são salvos automaticamente em um rascunho no Supabase, privado por conta e reunião. Para continuar em outro computador, entre com a mesma conta e abra a reunião no Redator. Se já houver um rascunho neste navegador, clique uma vez em **Salvar rascunho no Supabase** para ativar a sincronização. Uma sessão local com a mesma instância, data, horário e pelo menos um tema em comum também pode ser recuperada dessa forma. Se uma pauta for retirada, suas anotações ficam em **Registros recuperados**.

Use **Exportar Sessão** para baixar uma cópia de reserva em JSON. Se a conexão cair enquanto o editor estiver aberto, as alterações ficam neste navegador e a sincronização é retomada quando a conexão volta. Se a reunião já tiver sido aberta na aba, uma falha de conexão ao reabrir oferece **Baixar cópia local em JSON**.

### Ativação no Supabase

1. Escolha um projeto Supabase. Execute as migrações [001](supabase/migrations/001_reunioes.sql) e [002](supabase/migrations/002_rascunhos.sql), nessa ordem, no SQL Editor. Elas criam as tabelas e as permissões de acesso do Redator.
2. Configure a URL e a chave publicável do projeto em [js/reunioes-config.js](js/reunioes-config.js). Use a chave `sb_publishable_...` ou `anon`. Guarde as chaves secretas e a chave `service_role` fora do site.
3. Em **Authentication → Users**, crie as contas individuais de quem vai usar o módulo e confirme os e-mails. Mantenha o cadastro público desabilitado em projetos dedicados ao Redator. Cada pessoa usa seu próprio e-mail e senha.
4. Na tabela `redator_organizadores`, cadastre o e-mail confirmado de cada pessoa autorizada a criar reuniões e a instância `conselho` ou `nde`. Um e-mail pode ter as duas instâncias. No app, o organizador abre a reunião e concede **Editar** ou **Consultar** aos demais participantes e compartilha o link por seu canal habitual.
5. Publique o site estático. Confira com duas contas que quem recebeu apenas consulta consegue ver a pauta e que as alterações de uma conta editora aparecem na outra sessão.

O endereço `reunioes.html` já é o destino que pode ser usado posteriormente em um atalho no Cardume.
