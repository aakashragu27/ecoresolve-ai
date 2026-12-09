# EcoResolve AI service: FastAPI + CLIP + MiniLM + ChromaDB, CPU only.
# Built for a Hugging Face Space (Docker SDK, free "CPU basic" hardware), which
# expects the app on port 7860 and runs it as user 1000. Works on any Docker host.
FROM python:3.11-slim

# Run as a normal user (Hugging Face Spaces requirement, and safer anyway)
RUN useradd -m -u 1000 user
USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    HF_HOME=/home/user/.cache/huggingface \
    PYTHONUNBUFFERED=1 \
    LOAD_MODELS=1 \
    KB_BACKEND=auto
WORKDIR /home/user/app

# Dependencies first, so code changes do not reinstall torch
COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir --user -r requirements.txt

# Download CLIP and MiniLM at build time: the image is bigger, but a cold start
# only loads the models from disk (seconds) instead of downloading 700 MB
RUN python -c "from transformers import CLIPModel, CLIPProcessor, AutoModel, AutoTokenizer; \
CLIPModel.from_pretrained('openai/clip-vit-base-patch32'); CLIPProcessor.from_pretrained('openai/clip-vit-base-patch32'); \
AutoModel.from_pretrained('sentence-transformers/all-MiniLM-L6-v2'); AutoTokenizer.from_pretrained('sentence-transformers/all-MiniLM-L6-v2')"

# The models are now inside the image. Offline mode stops transformers from
# asking huggingface.co for updates on every cold start (slower, and it can
# fail or be rate-limited), so a cold start only reads the files from disk.
ENV HF_HUB_OFFLINE=1     TRANSFORMERS_OFFLINE=1

COPY --chown=user app ./app
COPY --chown=user knowledge_base ./knowledge_base

EXPOSE 7860
# PORT lets other hosts (Render, Railway, ...) choose the port
CMD ["sh", "-c", "python -m uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860}"]
