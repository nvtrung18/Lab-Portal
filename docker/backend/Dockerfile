FROM maven:3.9-eclipse-temurin-21 AS build

WORKDIR /workspace
COPY server/pom.xml server/pom.xml
RUN mvn -f server/pom.xml dependency:go-offline -B
COPY server/src server/src
RUN mvn -f server/pom.xml clean package -DskipTests -B

FROM eclipse-temurin:21-jre

# APP_RAG_OCR_TESSDATA_PATH turns on OCR for scanned PDFs/images in the knowledge base (see AiRagFileTextExtractor).
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError" \
    SPRING_PROFILES_ACTIVE=prod \
    PORT=8080 \
    APP_RAG_OCR_TESSDATA_PATH=/opt/tessdata

WORKDIR /app
# Tesseract engine + Vietnamese/English language data. libtesseract-dev provides the unversioned libtesseract.so that
# Tess4J loads; the symlink gives the language data a stable path whatever the Ubuntu release puts it under.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl tesseract-ocr tesseract-ocr-vie tesseract-ocr-eng libtesseract-dev \
    && rm -rf /var/lib/apt/lists/* \
    && TESSDATA="$(dirname "$(find /usr/share -name vie.traineddata -print -quit)")" \
    && test -f "$TESSDATA/eng.traineddata" \
    && ln -s "$TESSDATA" /opt/tessdata \
    && mkdir -p /app/storage /app/uploads \
    && useradd --system --uid 10001 --home-dir /app labportal
COPY --from=build /workspace/server/target/*.jar /app/application.jar
RUN chown -R labportal:labportal /app

USER labportal
EXPOSE 8080

ENTRYPOINT ["java", "-jar", "/app/application.jar"]
