# At least as new as the server (Supabase runs Postgres 17). openssl encrypts the second copy.
FROM postgres:17-alpine
RUN apk add --no-cache openssl
COPY backup.sh /usr/local/bin/backup
RUN chmod +x /usr/local/bin/backup
ENTRYPOINT ["backup"]
CMD ["daily"]
HEALTHCHECK --interval=10m --timeout=10s --start-period=15m CMD ["backup", "healthy"]
