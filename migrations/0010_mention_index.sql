-- Open pages look for unread mentions every few seconds. This lets them skip the messages that mention nobody.
CREATE INDEX messages_by_mention ON messages (channel_id, id) WHERE mentions IS NOT NULL;
