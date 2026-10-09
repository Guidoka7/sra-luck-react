-- Projeto xkoewdrblitvzxqpnvfk. Segredo exclusivo do cron criado dentro do Vault.
-- Não usa nem copia a service role. Não retorna valores de credenciais.
do $vault$
declare v_id uuid;
begin
  if not exists(select 1 from vault.secrets where name='sra_luck_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'sra_luck_cron_secret','Autorização exclusiva Supabase para cron da aplicação');
  end if;
  select id into v_id from vault.secrets where name='sra_luck_app_url';
  if v_id is null then
    perform vault.create_secret('https://sra-luck-react-tan.vercel.app','sra_luck_app_url','Destino de produção dos agendadores');
  else
    perform vault.update_secret(v_id,'https://sra-luck-react-tan.vercel.app');
  end if;
end;
$vault$;
