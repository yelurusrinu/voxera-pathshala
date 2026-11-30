FROM debian:bookworm-slim AS whisper
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake git ca-certificates && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 --branch v1.7.6 https://github.com/ggml-org/whisper.cpp /src
WORKDIR /src
RUN cmake -B build -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DWHISPER_BUILD_TESTS=OFF \
 && cmake --build build -j --config Release --target whisper-server

FROM python:3.12-slim AS deps
RUN apt-get update && apt-get install -y --no-install-recommends build-essential git && rm -rf /var/lib/apt/lists/*
RUN python -m venv /venv
ENV PATH=/venv/bin:$PATH
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
COPY requirements.txt /tmp/
RUN GIT_LFS_SKIP_SMUDGE=1 pip install --no-cache-dir -r /tmp/requirements.txt

FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl libgomp1 libsndfile1 && rm -rf /var/lib/apt/lists/*
COPY --from=whisper /src/build/bin/whisper-server /usr/local/bin/
COPY --from=deps /venv /venv
ENV PATH=/venv/bin:$PATH HF_HOME=/hf LOCAL_VOICE_HOST=0.0.0.0 PYTHONUNBUFFERED=1
WORKDIR /app
COPY *.py docker-start.sh ./
EXPOSE 8775
CMD ["./docker-start.sh"]
