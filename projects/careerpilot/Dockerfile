FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY local_backend local_backend
COPY ui ui
RUN useradd -m app && mkdir /app/data && chown app:app /app/data
USER app
EXPOSE 8000
CMD ["uvicorn","local_backend.main:app","--host","0.0.0.0","--port","8000"]
