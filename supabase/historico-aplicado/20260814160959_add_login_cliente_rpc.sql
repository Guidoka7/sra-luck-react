
-- Função segura para login do cliente por CPF + data de nascimento.
-- Roda com privilégio elevado (SECURITY DEFINER), mas só devolve dados
-- não sensíveis do cliente, e só quando CPF + nascimento batem.
create or replace function public.verificar_login_cliente(p_cpf text, p_data_nascimento date)
returns table (
  id uuid,
  nome_completo text,
  procedimento text,
  status_cirurgia status_cirurgia,
  status_financeiro status_financeiro
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  select c.id, c.nome_completo, c.procedimento, c.status_cirurgia, c.status_financeiro
  from public.clientes c
  where c.cpf = p_cpf
    and c.data_nascimento = p_data_nascimento
    and c.ativo = true;
end;
$$;

-- Libera a execução dessa função para visitantes não logados (anon)
grant execute on function public.verificar_login_cliente(text, date) to anon;
