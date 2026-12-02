# Unprompted: public-demo image (used for the Vercel deployment, see DEPLOY.md).
# Not needed for running the app on your own computer: use ./run.sh for that.

# ---- Stage 1: compile the Java sources (JDK) ----
FROM eclipse-temurin:17-jdk AS build
WORKDIR /app
COPY src ./src
RUN mkdir -p out \
 && javac --release 11 -encoding UTF-8 -d /app/out $(find src -name '*.java')

# ---- Stage 2: a small runtime image (JRE only) ----
FROM eclipse-temurin:17-jre
RUN useradd --system --no-create-home --uid 10001 unprompted
WORKDIR /app
COPY --from=build /app/out ./out
COPY web ./web
COPY seed ./seed

# PUBLIC_MODE=true: rate limits, security headers, nothing on disk; the page keeps each visitor's data in their browser.
# The server listens on 0.0.0.0:8080 inside the container; only the hosting platform can reach it.
ENV PUBLIC_MODE=true \
    PORT=8080 \
    UNPROMPTED_NO_BROWSER=1 \
    CLIENT_IP_HEADER=x-vercel-forwarded-for \
    JAVA_TOOL_OPTIONS="-Xmx400m -XX:+UseSerialGC"

USER unprompted
EXPOSE 8080
CMD ["java", "-cp", "out", "com.unprompted.App"]
