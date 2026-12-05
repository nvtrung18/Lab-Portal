package com.web.labportalbackend.ai.enums;

/**
 * System roles the assistants authorize against. Each constant is the name of a real role in the role table.
 * {@code ADMIN} also covers the Lab Head (who always holds ADMIN), {@code FACILITY_MANAGER} is the facility (CSVC)
 * manager, and {@code STUDENT} is the base role of every registered user (Guest or Member is derived from the
 * projects the user belongs to). {@code LAB_MANAGER} is the legacy role of the previous model, kept so accounts
 * created before the change keep their access.
 */
public enum AiAssistantSystemRole {
    ADMIN,
    LAB_MANAGER,
    FACILITY_MANAGER,
    STUDENT;

    /** The role under which the holder may manage lab sessions, preferring the narrowest scope. */
    public static java.util.Optional<AiAssistantSystemRole> labManagerRole(java.util.Set<AiAssistantSystemRole> roles) {
        return java.util.stream.Stream.of(LAB_MANAGER, FACILITY_MANAGER, ADMIN).filter(roles::contains).findFirst();
    }
}
