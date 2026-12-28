FROM python:3.14-slim

# Needed to build a couple of requirements.txt packages (cryptography,
# reportlab) when PyPI has no prebuilt wheel for this exact image's
# platform; removed again after pip install so the final image stays slim.
RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Panchang: NASA JPL DE421 ephemeris (~17 MB, years 1900-2053), downloaded
# once at build time instead of being committed to git (see panchang.py).
RUN python -c "from skyfield.api import Loader; Loader('/app/.ephemeris', verbose=False)('de421.bsp')"

RUN useradd --create-home --shell /usr/sbin/nologin appuser \
    && chown -R appuser:appuser /app
USER appuser

# Render (and most PaaS) inject $PORT at runtime; default to 8000 for
# local `docker run`. Workers=2 is a sane default for the smallest
# paid tier's single vCPU -- raise WEB_CONCURRENCY as you scale up.
ENV PORT=8000 \
    WEB_CONCURRENCY=2
EXPOSE 8000

# --proxy-headers / --forwarded-allow-ips: every request arrives through
# Render's proxy (and Vercel's /api rewrite), so without these the app
# sees the proxy's address as every visitor's IP -- one shared IP that
# per-IP login limits would lock out for everyone at once -- and http
# instead of https.
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT} --workers ${WEB_CONCURRENCY} --proxy-headers --forwarded-allow-ips='*'"]
