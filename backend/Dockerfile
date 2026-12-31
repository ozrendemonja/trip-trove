FROM mcr.microsoft.com/openjdk/jdk:25-ubuntu AS libraries

WORKDIR /opt/app
COPY --chmod=755 gradlew ./
COPY gradle ./gradle
COPY settings.gradle.kts build.gradle.kts ./
RUN --mount=type=cache,target=/root/.gradle,sharing=locked \
    ./gradlew copyDockerLibraries --no-daemon

FROM libraries AS gradle-build

# Keep incremental compiler state, but never select a JAR left by an earlier build.
RUN --mount=type=bind,source=src/main,target=src/main \
    --mount=type=cache,target=/root/.gradle,sharing=locked \
    --mount=type=cache,id=trip-trove-project,target=/opt/app/.gradle,sharing=locked \
    --mount=type=cache,id=trip-trove-build,target=/opt/app/build,sharing=locked \
    --mount=type=tmpfs,target=/opt/app/build/libs \
    ./gradlew build -x test -x jar --no-daemon --build-cache --configuration-cache \
    && java -Djarmode=tools -jar build/libs/*.jar extract \
        --layers application --destination /out --application-filename app.jar

RUN jdeps --ignore-missing-deps -q --recursive --multi-release 25 \
    --print-module-deps --class-path 'build/docker/lib/*' /out/application/app.jar > deps.info

# Seed the mount root and its events directory when Docker creates the named volume.
RUN install -d -m 0755 /runtime-home/observability/events

# Only relink Java when the required modules change.
FROM mcr.microsoft.com/openjdk/jdk:25-ubuntu AS jre-build

WORKDIR /opt/app
COPY --from=gradle-build /opt/app/deps.info ./
RUN jlink \
    --add-modules $(cat deps.info) \
    --strip-debug \
    --compress=zip-9 \
    --dedup-legal-notices=error-if-not-same-content \
    --no-header-files \
    --no-man-pages \
    --output /customjre

FROM gcr.io/distroless/java-base-debian13:nonroot
ENV LANG=C.UTF-8
ENV JAVA_HOME=/opt/java/openjdk
ENV PATH="${JAVA_HOME}/bin:${PATH}"
COPY --from=jre-build /customjre $JAVA_HOME

WORKDIR /home/nonroot
COPY --chown=nonroot:nonroot --from=gradle-build /runtime-home/ ./
COPY --chown=nonroot:nonroot --from=libraries /opt/app/build/docker/lib ./lib
COPY --chown=nonroot:nonroot --from=gradle-build /out/application/app.jar ./
CMD ["java", "-jar", "app.jar"]