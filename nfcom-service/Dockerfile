FROM python:3.12-slim-bookworm
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends libxml2 libxslt1.1 ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 1001 --home-dir /app --create-home --shell /usr/sbin/nologin provix
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY trust/icp-brasil-v5.crt trust/icp-brasil-v10.crt /usr/local/share/ca-certificates/
RUN update-ca-certificates
COPY app.py .
RUN chown -R provix:provix /app
USER provix
EXPOSE 5001
CMD ["python", "app.py"]
