CREATE TABLE exchange_rates (
  id integer, currency_code text, rate double precision, tt_buy_rate double precision,
  tt_sell_rate double precision, spread double precision, source text, rate_date date,
  fetched_at timestamp
);

CREATE TABLE alerts (
  id integer, currency_code text, condition text, threshold double precision, is_active boolean,
  last_triggered_at timestamp, created_at timestamp
);

INSERT INTO exchange_rates VALUES
  (1, 'USD', 1460, NULL, NULL, NULL, 'koreaexim', '2026-12-21', '2026-12-21 11:05:00'),
  (2, 'CNH', 203, NULL, NULL, NULL, 'koreaexim', '2026-12-21', '2026-12-21 11:05:00'),
  (3, 'USD', 1461, NULL, NULL, NULL, 'koreaexim', '2026-12-21', '2026-12-21 11:10:00'),
  (4, 'JPY', 910, 905, 915, 10, 'hanabank', '2026-12-21', '2026-12-21 11:00:00'),
  (5, 'GBP', 1800, NULL, NULL, NULL, 'demo', '2026-12-21', '2026-12-21 11:00:00'),
  (6, 'AUD', 0, NULL, NULL, NULL, 'koreaexim', '2026-12-21', '2026-12-21 11:00:00'),
  (7, 'CAD', 1040, 1030, 1050, 20, 'koreaexim', '2026-12-21', '2026-12-21 11:00:00');

INSERT INTO alerts VALUES
  (5, 'USD', 'below', 1450, TRUE, '2026-12-21 11:00:00', '2026-12-20 03:00:00'),
  (6, 'JPY', 'above', 950, FALSE, NULL, '2026-12-20 04:00:00');
