FROM eclipse-temurin:21-jre

WORKDIR /app

COPY target/notification-service-*.jar app.jar

USER 10001

EXPOSE 8084

ENTRYPOINT ["java", "-jar", "app.jar"]
