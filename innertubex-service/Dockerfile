FROM gradle:9-jdk21 AS build
WORKDIR /workspace
COPY . .
RUN gradle --no-daemon installDist

FROM eclipse-temurin:21-jre-jammy AS jre
FROM python:3.12-slim-bookworm
COPY --from=jre /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk
ENV PATH="/opt/java/openjdk/bin:${PATH}"
WORKDIR /app
COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY innertube_bridge.py ./innertube_bridge.py
COPY --from=build /workspace/build/install/aura-innertubex-service /app
COPY --from=build /workspace/LICENSE-InnerTubeX.txt /workspace/NOTICE.md /app/notices/
COPY LICENSE-Innertube-Python.txt /app/notices/
ENV PORT=8080
EXPOSE 8080
USER 10001
ENTRYPOINT ["/app/bin/aura-innertubex-service"]
