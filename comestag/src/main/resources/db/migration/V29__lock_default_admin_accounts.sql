-- Leave accounts whose passwords have already been changed untouched.
UPDATE accounts
SET status = 'LOCKED', updated_at = now()
WHERE type = 'ADMIN'
  AND (
    (email = 'admin@comstag.com' AND password_hash IN (
      '$2a$10$n8BTO.VZAO1Y2v0WMbNm6ei4/IAlvWfqRr.X1dvnIdCT/uJaKLbyy',
      '$2a$10$N/uhgFD0aDnyalBvy4J4o.HaGUltOjHiDEKhLQSvPfGboR8siAvqq'
    ))
    OR (email = 'tester@comstag.com'
      AND password_hash = '$2a$10$rmEN/4FN6wl8ZQ6xjPucSO4zls4UOjSVMHhRbtTWgX9V.I53WUtGW')
  );
