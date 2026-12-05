-- Align the free introductory booking with the published 15-minute offer and
-- keep career guidance closed until its summer 2027 launch.
UPDATE services
SET duration_minutes = CASE WHEN slug = 'tutustumiskeskustelu' THEN 15 ELSE duration_minutes END,
    active = CASE WHEN slug IN ('uraohjaus', 'opinto-ohjaus') THEN 0 ELSE active END,
    updated_at = unixepoch() * 1000
WHERE slug IN ('tutustumiskeskustelu', 'uraohjaus', 'opinto-ohjaus');
