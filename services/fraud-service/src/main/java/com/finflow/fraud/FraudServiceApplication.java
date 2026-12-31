package com.finflow.fraud;

import com.finflow.fraud.messaging.DeadLetterReplayRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.ConfigurableApplicationContext;

@SpringBootApplication
public class FraudServiceApplication {

    public static void main(String[] args) {

        ConfigurableApplicationContext context =
                SpringApplication.run(FraudServiceApplication.class, args);

        if (context.getEnvironment().matchesProfiles(
                DeadLetterReplayRunner.PROFILE)) {
            System.exit(SpringApplication.exit(context));
        }
    }

}
