-- Clean up duplicate NO ACTION foreign keys created alongside inline ON DELETE CASCADE
-- constraints so admin account and RFQ deletion succeeds cleanly in PostgreSQL.

ALTER TABLE rfqs DROP CONSTRAINT IF EXISTS fk_rfq_organization;
ALTER TABLE rfq_proposals DROP CONSTRAINT IF EXISTS fk_rfq_proposal_rfq;
ALTER TABLE rfq_proposals DROP CONSTRAINT IF EXISTS fk_rfq_proposal_organization;
ALTER TABLE conversations DROP CONSTRAINT IF EXISTS fk_conversation_participant1;
ALTER TABLE conversations DROP CONSTRAINT IF EXISTS fk_conversation_participant2;
ALTER TABLE messages DROP CONSTRAINT IF EXISTS fk_message_conversation;
ALTER TABLE messages DROP CONSTRAINT IF EXISTS fk_message_sender;

-- Ensure refresh_token rows cascade when an account is deleted.
ALTER TABLE refresh_token DROP CONSTRAINT IF EXISTS refresh_token_user_id_fkey;
ALTER TABLE refresh_token
    ADD CONSTRAINT refresh_token_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES accounts(id) ON DELETE CASCADE;
