-- Copia do historico do Supabase: migracao do BI Vendas aplicada direto no banco em 16/12/2026 (ja esta no ar).

create table if not exists bi.ref_prazo (cod text primary key, nome text);
create table if not exists bi.ref_modo (cod text primary key, nome text);
create table if not exists bi.ref_gcli (cod int primary key, nome text);
create table if not exists bi.ref_seg (cod int primary key, nome text);
create table if not exists bi.ref_hier (ven_cod int primary key, vendedor text, supervisora text, gerente text);
alter table bi.ref_prazo enable row level security;
alter table bi.ref_modo enable row level security;
alter table bi.ref_gcli enable row level security;
alter table bi.ref_seg enable row level security;
alter table bi.ref_hier enable row level security;
insert into bi.ref_seg (cod, nome) values (1,'Cozinhas industriais'),(2,'Geral'),(3,'Restaurantes/bares'),(4,'Corporativos'),(5,'Outros'),(6,'Concessionária'),(7,'Lanchonetes'),(8,'Clínicas e hospitais'),(9,'Lojas de rua'),(10,'Comércio varejista'),(11,'Órgão público'),(12,'Posto de gasolina'),(13,'Bancos'),(14,'Conservadora de limpeza'),(15,'Colégios/faculdades/creches'),(16,'Hotel/pousada/motel'),(17,'Indústria'),(18,'Condomínios'),(19,'Construtoras'),(20,'Clubes'),(21,'Igrejas'),(22,'Revendas'),(23,'Clínicas-loja'),(24,'Padaria'),(25,'Mercados'),(26,'Pessoa física'),(27,'Hortifruti'),(28,'Comércio atacadista') on conflict (cod) do nothing;
