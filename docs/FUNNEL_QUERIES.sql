-- Curricumax Conversion Funnel Query Sheet

-- 1. Overall step-by-step conversion funnel (unique users)
select * from public.conversion_funnel_view;

-- 2. Daily signup-to-paid cohort breakdown (last 30 days)
select
  date_trunc('day', created_at) as day,
  count(distinct user_id) filter (where event_name = 'signup') as signups,
  count(distinct user_id) filter (where event_name = 'score_viewed') as score_viewed,
  count(distinct user_id) filter (where event_name = 'paywall_viewed') as paywall_viewed,
  count(distinct user_id) filter (where event_name in ('payment_succeeded', 'paid')) as paid
from public.funnel_events
where created_at >= now() - interval '30 days'
group by 1
order by 1 desc;

-- 3. Paywall trigger breakdown (which action drives upgrades)
select
  metadata ->> 'trigger' as paywall_trigger,
  count(distinct user_id) as unique_users
from public.funnel_events
where event_name = 'paywall_viewed'
group by 1
order by 2 desc;
