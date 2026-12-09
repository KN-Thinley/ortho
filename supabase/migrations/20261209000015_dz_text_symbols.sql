-- Let Dzongkha/dialect text carry punctuation, symbols and digits (? ( ) / - " ' …)
-- alongside Tibetan, while still rejecting Latin letters and still requiring at
-- least one Tibetan base letter. Mirrors lib/dz/validate.ts.
--
-- Code points are written as \uXXXX only (see 20261207000002_core_tables.sql).
-- Allowed non-Tibetan set: U+0021–U+0040 (punctuation + digits), U+005B–U+0060,
-- U+007B–U+007E, en/em dash, curly quotes, ellipsis.

alter domain public.dz_text drop constraint dz_text_check;

alter domain public.dz_text add constraint dz_text_check
  check (
    value ~ '^[ༀ-࿿​ !-@[-`{-~–—‘’“”…]+$'
    and value ~ '[ༀཀ-ཬྈ-ྌ]'
    and char_length(value) <= 200
  );
