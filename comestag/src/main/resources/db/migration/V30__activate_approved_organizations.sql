-- Organizations approved before approval activated the account remain PENDING and
-- cannot use the platform. Activate them; unapproved and locked accounts are unchanged.
UPDATE accounts
SET status = 'ACTIVE', updated_at = now()
WHERE status = 'PENDING'
  AND id IN (SELECT account_id FROM organizations WHERE approved = true);
