from fastapi import FastAPI

app = FastAPI()

@app.get("/health")
def healthAPI():
    return { "status": True, "message": "API Working" }