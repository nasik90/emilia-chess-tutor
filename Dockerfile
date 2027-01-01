FROM node:24-alpine AS ui
WORKDIR /src
COPY frontend/package*.json ./
RUN npm ci --no-fund --no-audit
COPY frontend/ .
COPY backend/lessons.json /backend/lessons.json
RUN CHECK_COURSE=1 npm test && npm run build

FROM golang:1.27-alpine AS api
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ .
RUN CGO_ENABLED=0 go test ./... && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tutor .

FROM alpine:3.23
RUN apk add --no-cache ca-certificates
WORKDIR /app
COPY --from=api /tutor ./tutor
COPY --from=ui /src/dist ./web
ENV LISTEN=:8080 WEB_DIR=/app/web
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["/app/tutor"]
