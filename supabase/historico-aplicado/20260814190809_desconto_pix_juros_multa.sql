alter table configuracoes
  add column if not exists desconto_pix_percentual numeric(5,2) not null default 0
  check (desconto_pix_percentual >= 0 and desconto_pix_percentual <= 100);

comment on column configuracoes.desconto_pix_percentual is
  'Desconto (%) aplicado apenas sobre juros + multa quando a cliente paga a parcela vencida via PIX. Não afeta o valor principal da parcela.';
