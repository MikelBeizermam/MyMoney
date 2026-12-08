-- The card's name as Apple Wallet reports it (e.g. "FlyCard pemium select").
-- Set when a payment arrives from a card for the first time; kept when the user renames
-- the card, so later payments still match it.
alter table public.cards add column wallet_name text;

comment on column public.cards.wallet_name is 'Card name as reported by Apple Wallet; used to match Apple Pay payments.';
