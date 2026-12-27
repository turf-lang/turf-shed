-- Every open page counts its reader's proposals each few seconds. Without this, each count reads every decision.
CREATE INDEX proposals_by_owner ON decisions (owner_id) WHERE state = 'proposed';
