# syntax=docker/dockerfile:1

# ---------- build ----------
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Restore first, so a code-only change does not re-download every package.
COPY MessApp.slnx ./
COPY MessApp.Domain/*.csproj        MessApp.Domain/
COPY MessApp.Application/*.csproj   MessApp.Application/
COPY MessApp.Infrastructure/*.csproj MessApp.Infrastructure/
COPY MessApp.API/*.csproj           MessApp.API/
RUN dotnet restore MessApp.API/MessApp.API.csproj

COPY . .
RUN dotnet publish MessApp.API/MessApp.API.csproj -c Release -o /app --no-restore

# ---------- runtime ----------
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

# QuestPDF rasterises text through fontconfig. The aspnet image ships neither
# fontconfig nor any font, so without these the PDF report comes out as boxes.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libfontconfig1 fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# Fly routes to this port; see internal_port in fly.toml.
ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_RUNNING_IN_CONTAINER=true

# Don't run as root.
RUN useradd -m -u 1001 app && chown -R app /app
USER app

COPY --from=build --chown=app /app ./

EXPOSE 8080
ENTRYPOINT ["dotnet", "MessApp.API.dll"]
