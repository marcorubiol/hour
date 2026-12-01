-- Rollback for 20261202100000_late_notice_withdraw.sql
-- Drop the two new RPCs and restore the prior definitions of late_state,
-- roadsheet_late_notices, roadsheet_late_move_plan and get_public_roadsheet
-- from 20261128151000_late_from_app.sql, 20261106100000_roadsheet_late_notice.sql
-- and 20261201100000_ficha_stay_driver_expenses.sql before dropping withdrawn_at.

DROP FUNCTION IF EXISTS public.withdraw_roadsheet_late(uuid);
DROP FUNCTION IF EXISTS public.withdraw_public_roadsheet_late(text);
-- Then re-apply CREATE OR REPLACE for late_state, roadsheet_late_notices,
-- roadsheet_late_move_plan and get_public_roadsheet without withdrawn_at filter,
-- and finally:
-- ALTER TABLE public.roadsheet_late_notice DROP COLUMN IF EXISTS withdrawn_at;
