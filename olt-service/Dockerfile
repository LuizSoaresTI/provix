FROM python:3.13-slim-bookworm
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --system --uid 1001 --home-dir /app --create-home --shell /usr/sbin/nologin provix
COPY app.py .
RUN chown -R provix:provix /app
USER provix
ENV OLT_SERVICE_HOST=0.0.0.0
ENV OLT_SERVICE_PORT=5000
EXPOSE 5000
CMD ["python", "app.py"]
