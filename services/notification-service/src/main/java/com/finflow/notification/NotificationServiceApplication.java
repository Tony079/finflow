package com.finflow.notification;

import com.finflow.notification.consumer.DeadLetterReplayRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.context.ConfigurableApplicationContext;

@SpringBootApplication
@ConfigurationPropertiesScan
public class NotificationServiceApplication {

    public static void main(String[] args) {

        ConfigurableApplicationContext context =
                SpringApplication.run(NotificationServiceApplication.class, args);

        if (context.getEnvironment().matchesProfiles(
                DeadLetterReplayRunner.PROFILE)) {
            System.exit(SpringApplication.exit(context));
        }
    }

}
