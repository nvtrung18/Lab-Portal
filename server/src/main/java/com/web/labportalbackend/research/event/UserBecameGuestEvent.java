package com.web.labportalbackend.research.event;

/**
 * Published, inside the transaction that removes the last project membership of a user, when that user is a Guest
 * again. Modules that hand out facility assignments react to it (booking drops the cleaning duties).
 */
public record UserBecameGuestEvent(Long userId) {
}
