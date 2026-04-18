FROM postgres:17

# Install pg_cron extension (pg_trgm is included in contrib by default)
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        postgresql-17-cron \
    && rm -rf /var/lib/apt/lists/*

# Custom postgresql.conf overrides
COPY postgresql.conf /etc/postgresql/custom.conf

# Append custom config to the default
RUN echo "include '/etc/postgresql/custom.conf'" >> /usr/share/postgresql/postgresql.conf.sample
