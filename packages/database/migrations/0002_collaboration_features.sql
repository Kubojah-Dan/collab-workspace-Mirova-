CREATE TABLE invites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id uuid NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE,
    role access_role NOT NULL CHECK (role <> 'owner'),
    expires_at timestamptz NOT NULL,
    redeemed_at timestamptz,
    created_by uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invites_item_pending ON invites(item_id, expires_at) WHERE redeemed_at IS NULL;

CREATE TABLE comment_threads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id uuid NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    anchor_type text NOT NULL CHECK (anchor_type IN ('document', 'shape', 'canvas', 'unanchored')),
    anchor_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    quoted_text text,
    created_by uuid NOT NULL REFERENCES users(id),
    resolved_at timestamptz,
    resolved_by uuid REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX comment_threads_item_timeline ON comment_threads(item_id, created_at DESC);

CREATE TABLE comments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id uuid NOT NULL REFERENCES comment_threads(id) ON DELETE CASCADE,
    parent_id uuid REFERENCES comments(id) ON DELETE CASCADE,
    author_id uuid NOT NULL REFERENCES users(id),
    body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 10000),
    created_at timestamptz NOT NULL DEFAULT now(),
    edited_at timestamptz
);
CREATE INDEX comments_thread_timeline ON comments(thread_id, created_at);

CREATE TABLE recovery_copies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id uuid NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    generation integer NOT NULL CHECK (generation > 0),
    y_state bytea NOT NULL,
    label text NOT NULL DEFAULT 'Recovered offline edits',
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX recovery_copies_user_timeline ON recovery_copies(user_id, created_at DESC);
