package com.finflow.notification.consumer;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.ExitCodeGenerator;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/** One-off replay job; the main class exits the JVM when it is done. */
@Component
@Profile(DeadLetterReplayRunner.PROFILE)
public class DeadLetterReplayRunner
        implements ApplicationRunner, ExitCodeGenerator {

    public static final String PROFILE = "dlt-replay";

    private final DeadLetterReplayer replayer;
    private int exitCode;

    public DeadLetterReplayRunner(DeadLetterReplayer replayer) {
        this.replayer = replayer;
    }

    @Override
    public void run(ApplicationArguments args) {
        exitCode = replayer.replay().failed() == 0 ? 0 : 1;
    }

    @Override
    public int getExitCode() {
        return exitCode;
    }
}
