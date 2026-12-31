package com.finflow.fraud.exception;

/** The event can never be processed, so it goes to the DLT without retries. */
public class InvalidEventException extends RuntimeException {

    public InvalidEventException(String message) {
        super(message);
    }
}
