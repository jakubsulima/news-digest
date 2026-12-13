alter table public.reader_digest_settings
  add column reader_locale text not null default 'en' check (reader_locale in ('pl', 'en'));
