-- #2639: a checkout the old owner opened before a transfer of ownership and paid after it is
-- cancelled and refunded. The subscription the group held at the transfer is not: it was paid for
-- before, runs out its period and keeps sending events, also once the new owner's replaced it. This
-- column names that one, so its old owner cannot turn its renewal back on and get a refund.
ALTER TABLE billing_handed_over_customers ADD COLUMN provider_subscription_id VARCHAR(255);

-- A subscription the new owner's already replaced is not known any more. It stays `NULL` and is not
-- refunded either: its checkout named no payer, and only one that does is refunded.
UPDATE billing_handed_over_customers AS handed
SET provider_subscription_id = held.provider_subscription_id
FROM subscriptions AS held
WHERE held.group_id = handed.group_id
  AND held.provider_customer_id = handed.provider_customer_id;
