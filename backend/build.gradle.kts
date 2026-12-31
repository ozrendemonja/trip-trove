plugins {
    java
    id("org.springframework.boot") version "4.2.1"
    id("io.spring.dependency-management") version "1.1.7"
    id("org.springdoc.openapi-gradle-plugin") version "2.1.0"
    id("org.sonarqube") version "7.6.0.18749"
}

group = "com.triptrove"
version = "0.0.1-SNAPSHOT"

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(25)
    }
}

repositories {
    mavenCentral()
}

dependencies {
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springframework.boot:spring-boot-starter-opentelemetry")
    implementation("org.springframework.boot:spring-boot-starter-log4j2")
    modules {
        module("org.springframework.boot:spring-boot-starter-logging") {
            replacedBy("org.springframework.boot:spring-boot-starter-log4j2")
        }
    }
    implementation("org.springframework.boot:spring-boot-starter-data-jpa")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-liquibase")
    implementation("org.springdoc:springdoc-openapi-starter-webmvc-ui:3.3.0")
    runtimeOnly("org.postgresql:postgresql")

    compileOnly("org.projectlombok:lombok")
    annotationProcessor("org.projectlombok:lombok")
    annotationProcessor("org.apache.logging.log4j:log4j-core")

    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-testcontainers")
    testImplementation("org.testcontainers:testcontainers-junit-jupiter")
    testImplementation("org.testcontainers:testcontainers-postgresql")
    testImplementation("io.hypersistence:hypersistence-utils-hibernate-73:3.16.1")
    testImplementation("io.opentelemetry.proto:opentelemetry-proto:1.12.0-alpha")
    testImplementation("net.ttddyy:datasource-proxy:1.11.2")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<Test> {
    useJUnitPlatform()
}

tasks.compileJava {
    options.compilerArgs.addAll(listOf(
        "-Alog4j.graalvm.groupId=${project.group}",
        "-Alog4j.graalvm.artifactId=${project.name}",
    ))
}

tasks.register<Sync>("copyDockerLibraries") {
    val bootClasspath = checkNotNull(tasks.bootJar.get().classpath) { "bootJar has no classpath" }
    from(bootClasspath - sourceSets.main.get().output)
    into(layout.buildDirectory.dir("docker/lib"))
}

openApi {
    apiDocsUrl.set("http://localhost:8080/api-docs")
    outputDir.set(layout.buildDirectory.dir("openapi"))
    outputFileName.set("api-docs.json")
}