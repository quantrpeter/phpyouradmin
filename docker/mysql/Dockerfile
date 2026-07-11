FROM mysql:8.4

# Bake the demo seed script into the image so deployments don't need to copy
# it to the server. Scripts here run only on first boot with an empty data dir.
COPY init/ /docker-entrypoint-initdb.d/
