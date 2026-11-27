export interface CallScript {
    uuid: string;
    organisation_uuid: string;
    name: string;
    /** Rich-text HTML with contact placeholders. */
    content: string;
    is_default: boolean;
    created_by_user_uuid: string | null;
    created_at: string;
    updated_at: string;
}

export interface CallScriptPayload {
    name: string;
    content: string;
    is_default?: boolean;
}
