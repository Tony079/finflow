package com.finflow.notification.domain;

public enum NotificationStatus {

    /** Recorded, waiting for a delivery channel to pick it up. */
    PENDING,

    SENT,

    FAILED
}
