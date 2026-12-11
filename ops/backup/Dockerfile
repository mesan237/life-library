# Nightly backup job (ticket 23): pg_dump, encrypted with age, uploaded to
# Backblaze B2 (CA-East) with rclone. pg_dump 18 can dump Postgres 16 to 18.
FROM postgres:18-bookworm
RUN apt-get update \
 && apt-get install -y --no-install-recommends age rclone ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY backup.sh restore.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh
# rclone reads the B2 account and key from RCLONE_CONFIG_B2_ACCOUNT and _KEY (Fly secrets).
ENV RCLONE_CONFIG_B2_TYPE=b2
USER postgres
ENTRYPOINT []
CMD ["backup.sh"]
