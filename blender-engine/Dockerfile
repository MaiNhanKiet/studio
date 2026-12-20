FROM blenderkit/headless-blender:blender-5.2

USER root
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/venv \
    && useradd --system --user-group --create-home --home-dir /home/memora-engine --shell /usr/sbin/nologin memora-engine \
    && chmod a+rx /home/headless

WORKDIR /app
COPY engine.py worker.py /app/
RUN chmod 0444 /app/engine.py /app/worker.py
ENV BLENDER_EXE=/home/headless/blender/blender \
    BLENDER_ENGINE_BIND=0.0.0.0 \
    BLENDER_ENGINE_PORT=8100 \
    PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    HOME=/home/memora-engine DISPLAY="" XDG_CONFIG_HOME=/home/memora-engine/.config

USER memora-engine
# Fail the build if the non-root user cannot actually launch Blender.
RUN /home/headless/blender/blender --background --factory-startup --python-exit-code 1 --python-expr "import bpy,bmesh; print(bpy.app.version_string)" \
    && /opt/venv/bin/python -c "import ast,pathlib; ast.parse(pathlib.Path('/app/engine.py').read_text())"
HEALTHCHECK NONE
EXPOSE 8100
ENTRYPOINT ["/opt/venv/bin/python", "/app/engine.py"]
CMD []
