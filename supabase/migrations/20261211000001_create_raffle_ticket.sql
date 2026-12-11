-- 摸彩券名單（來源：李長榮尾牙_摸彩券_For印刷_20261211.xlsx，1139 筆，資料已另行匯入）
create table public.raffle_ticket (
  serial_no   text primary key,          -- 流水編號（保留前導 0，如 0001）
  emp_factory text not null,             -- 廠別
  emp_cname   text not null,             -- 姓名
  emp_id      text not null unique,      -- 工號（含 A00000708、2018030100、0000000008 等格式）
  qrcode      text not null unique,      -- qrcode內容（工號/姓名/廠別）
  created_at  timestamptz not null default now()
);

comment on table  public.raffle_ticket is '摸彩券名單（來源：李長榮尾牙_摸彩券_For印刷_20261211.xlsx）';
comment on column public.raffle_ticket.serial_no   is '流水編號';
comment on column public.raffle_ticket.emp_factory is '廠別';
comment on column public.raffle_ticket.emp_cname   is '姓名';
comment on column public.raffle_ticket.emp_id      is '工號';
comment on column public.raffle_ticket.qrcode      is 'qrcode內容';

alter table public.raffle_ticket enable row level security;
create policy "Allow public read access on raffle_ticket"
  on public.raffle_ticket for select using (true);
