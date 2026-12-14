# Portaria e Pix
A publicação com esta versão usa o LivePix para novos extras. Mantenha a configuração Cakto e o webhook antigo para conciliar as vendas de R$ 7 já emitidas. Não divulgue a oferta antiga para novas reservas.

Na aplicação LivePix, habilite payments:read e payments:write. Cadastre o webhook de pagamento em https://dona-zefa-pink.vercel.app/livepix com evento new do tipo payment. Consulte https://docs.livepix.gg/api para permissões, campos e eventos.

Na Vercel, em Production, mantenha as variáveis do Turso, ADMIN_SENHA, ORIGEM e INSTAGRAM. Acrescente as seguintes variáveis.

| Tipo | Nome | Valor |
|---|---|---|
| Config | LIVEPIX_CLIENT_ID | Identificador da aplicação |
| Secret | LIVEPIX_CLIENT_SECRET | Segredo da aplicação |
| Config | LIVEPIX_USER_ID | ID da conta recebedora, o userId do evento |

Faça o redeploy. Sem as três variáveis só o nome grátis é liberado. A conta precisa aceitar cobranças a partir de R$ 1. Antes de divulgar, confirme as condições da conta e faça um teste de ponta a ponta. No mesmo navegador, o cliente pode voltar ao site para retomar o Pix pendente. A confirmação depende da notificação do LivePix e da consulta à API. O painel atualiza em até três segundos após a gravação e a seleção de seguidores continua manual. Estornos LivePix exigem revisão manual.

Execute node --test pix.test.mjs no Node 24. A cópia em vercel-zefa também contém os arquivos da aplicação para projetos Vercel que usam essa subpasta como raiz.
