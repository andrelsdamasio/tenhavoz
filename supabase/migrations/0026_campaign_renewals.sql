-- Renovar sem perder o link nem o número.
--
-- Antes, "Renovar" criava uma campanha nova com link novo (sufixo aleatório)
-- e os cliques recomeçavam do zero. Agora a cópia guarda de qual campanha
-- veio (renews_campaign_id). Quando o pagamento da cópia confirma, ela
-- assume o link da anterior e a anterior fica com o link provisório da cópia.
-- O número público soma a cadeia inteira de versões.

alter table public.campaigns
  add column if not exists renews_campaign_id uuid references public.campaigns (id) on delete set null;

create index if not exists campaigns_renews_campaign_id_idx on public.campaigns (renews_campaign_id);

-- 1) Publica uma renovação: troca os links e publica, numa transação só.
--    Idempotente: se a cópia já está publicada, não faz nada (o webhook do
--    pagamento pode chegar mais de uma vez).
create or replace function public.publish_campaign_renewal(p_new uuid, p_expires_at timestamptz)
returns void
language plpgsql
as $$
declare
  v_new public.campaigns%rowtype;
  v_parent public.campaigns%rowtype;
begin
  select * into v_new from public.campaigns where id = p_new for update;
  if not found then
    raise exception 'campanha % não encontrada', p_new;
  end if;
  if v_new.status = 'published' then
    return;
  end if;

  if v_new.renews_campaign_id is not null then
    select * into v_parent from public.campaigns where id = v_new.renews_campaign_id for update;
    -- Só troca se a anterior é do mesmo dono e tem link.
    if found and v_parent.user_id = v_new.user_id and v_parent.slug is not null then
      update public.campaigns set slug = null where id = v_parent.id;
      update public.campaigns set slug = v_parent.slug where id = v_new.id;
      update public.campaigns set slug = v_new.slug where id = v_parent.id;
      v_new.slug := v_parent.slug;
    end if;
  end if;

  update public.campaigns
     set status = 'published', expires_at = p_expires_at
   where id = p_new;
end;
$$;

-- 2) Cliques e visualizações somando a campanha e todas as versões anteriores.
create or replace function public.campaign_lineage_totals(p_ids uuid[])
returns table (campaign_id uuid, views bigint, clicks bigint)
language sql stable
as $$
  with recursive chain (root_id, id, depth) as (
    select c.id, c.id, 0 from public.campaigns c where c.id = any (p_ids)
    union all
    select ch.root_id, p.renews_campaign_id, ch.depth + 1
      from chain ch
      join public.campaigns p on p.id = ch.id
     where p.renews_campaign_id is not null and ch.depth < 50
  )
  select ch.root_id,
         count(*) filter (where e.type = 'view'),
         count(*) filter (where e.type = 'click')
    from chain ch
    join public.events e on e.campaign_id = ch.id
   group by ch.root_id
$$;

-- 3) A versão publicada mais nova que descende desta (null se esta é a mais nova).
create or replace function public.campaign_newest_version(p_id uuid)
returns table (id uuid, slug text)
language sql stable
as $$
  with recursive d (id, depth) as (
    select p_id, 0
    union all
    select c.id, d.depth + 1
      from d
      join public.campaigns c on c.renews_campaign_id = d.id
     where c.status = 'published' and d.depth < 50
  )
  select c.id, c.slug
    from d
    join public.campaigns c on c.id = d.id
   where d.depth > 0
   order by d.depth desc, c.created_at desc
   limit 1
$$;

-- Só o servidor (service role) chama.
revoke execute on function public.publish_campaign_renewal(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.campaign_lineage_totals(uuid[]) from public, anon, authenticated;
revoke execute on function public.campaign_newest_version(uuid) from public, anon, authenticated;
grant execute on function public.publish_campaign_renewal(uuid, timestamptz) to service_role;
grant execute on function public.campaign_lineage_totals(uuid[]) to service_role;
grant execute on function public.campaign_newest_version(uuid) to service_role;
