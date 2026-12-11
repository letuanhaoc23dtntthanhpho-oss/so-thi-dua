-- Dữ liệu: details.extra ({points, reason} | null) → details.extras (mảng 0..10 dòng).
UPDATE "Evaluation"
SET details = (details - 'extra') || jsonb_build_object(
  'extras',
  CASE
    WHEN details->'extra' IS NULL OR details->'extra' = 'null'::jsonb THEN '[]'::jsonb
    ELSE jsonb_build_array(details->'extra')
  END
)
WHERE details ? 'extra';
